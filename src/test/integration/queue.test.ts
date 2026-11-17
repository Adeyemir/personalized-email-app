import { it, expect, beforeEach } from "vitest";
import { databaseTests } from "../database";
import { addContact } from "@/lib/contacts/service";
import { createDraft } from "@/lib/campaigns/service";
import { enqueue, changePause } from "@/lib/queue/enqueue";
import { claimBatch, budget } from "@/lib/queue/claim";
import { dispatch, processQueue, takeProviderSlot } from "@/lib/queue/process";
import { getPool } from "@/db/client";
import { getEnv } from "@/lib/env";
import { unsubscribe, validUnsubscribe } from "@/lib/unsubscribe";
import { SendError } from "@/lib/email/resend";
databaseTests();
beforeEach(() => {
  getEnv().DAILY_SEND_CAP = 100;
});
async function queued(n = 3) {
  for (let i = 0; i < n; i++)
    await addContact({ email: `person${i}@example.test`, consent: true });
  const { id } = await createDraft({
    name: "test",
    subject: "Hi {{first_name}}",
    body: "Hello",
  });
  await enqueue(id, { count: n, version: 1, confirmed: true });
  return id;
}
it("never sends inline during enqueue and queues a recipient once", async () => {
  const id = await queued();
  expect(
    (
      await getPool().query("SELECT status,provider_message_id FROM messages")
    ).rows.every((r) => r.status === "queued" && !r.provider_message_id),
  ).toBe(true);
  await expect(
    enqueue(id, { count: 3, version: 1, confirmed: true }),
  ).rejects.toMatchObject({ status: 409 });
});
it("concurrent claimers cannot claim a row twice or overrun the daily cap", async () => {
  await queued(6);
  getEnv().DAILY_SEND_CAP = 3;
  const [a, b] = await Promise.all([claimBatch(), claimBatch()]);
  expect([...a, ...b]).toHaveLength(3);
  expect(new Set([...a, ...b].map((r) => r.id)).size).toBe(3);
  expect((await budget()).remaining).toBe(0);
});
it("concurrent processors send each message once and include required footer/headers", async () => {
  await queued(6);
  const keys = new Set<string>();
  await Promise.all([
    processQueue(async (p, k) => {
      expect(keys.has(k)).toBe(false);
      keys.add(k);
      expect(p.headers?.["List-Unsubscribe-Post"]).toBe(
        "List-Unsubscribe=One-Click",
      );
      expect(p.html).toContain("Unsubscribe");
      expect(p.text).toContain(getEnv().POSTAL_ADDRESS);
      return k;
    }),
    processQueue(async (_p, k) => {
      expect(keys.has(k)).toBe(false);
      keys.add(k);
      return k;
    }),
  ]);
  expect(keys.size).toBe(6);
});
it("counts sent_at today even for delivered messages, excludes yesterday, and suppresses before sending", async () => {
  await queued(4);
  const rows = (await getPool().query("SELECT * FROM messages ORDER BY id"))
    .rows;
  await getPool().query(
    "UPDATE messages SET status='delivered',sent_at=clock_timestamp(),delivered_at=now() WHERE id=$1",
    [rows[0].id],
  );
  await getPool().query(
    "UPDATE messages SET status='sent',sent_at=date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'-interval '1 hour' WHERE id=$1",
    [rows[1].id],
  );
  getEnv().DAILY_SEND_CAP = 2;
  expect((await budget()).remaining).toBe(1);
  expect(await claimBatch()).toHaveLength(1);
  expect(await claimBatch()).toHaveLength(0);
});
it.each(["unsubscribed", "bounced", "complained"])(
  "rechecks %s after claiming",
  async (status) => {
    await queued(1);
    const [claim] = await claimBatch();
    await getPool().query("UPDATE contacts SET status=$2 WHERE id=$1", [
      claim.contact_id,
      status,
    ]);
    let calls = 0;
    expect(
      await dispatch(claim, async () => {
        calls++;
        return "id";
      }),
    ).toBe("suppressed");
    expect(calls).toBe(0);
  },
);
it("keeps old unsubscribe tokens idempotent with no mutation on lookup, including soft delete", async () => {
  await queued(1);
  const m = (await getPool().query("SELECT * FROM messages")).rows[0];
  expect(await validUnsubscribe(m.unsubscribe_token)).toBe(true);
  expect(
    (await getPool().query("SELECT status FROM contacts")).rows[0].status,
  ).toBe("active");
  await getPool().query("UPDATE contacts SET deleted_at=now()");
  await unsubscribe(m.unsubscribe_token);
  await unsubscribe(m.unsubscribe_token);
  expect(
    (await getPool().query("SELECT status FROM contacts")).rows[0].status,
  ).toBe("unsubscribed");
});
it("recovers expired leases with stable idempotency keys and stops after three retries", async () => {
  await queued(1);
  const keys: string[] = [];
  for (let i = 0; i < 4; i++) {
    await processQueue(async (_p, k) => {
      keys.push(k);
      throw new SendError("rate_limit", 429, "Try again", 1);
    });
    await getPool().query(
      "UPDATE messages SET next_attempt_at=now()-interval '1 second'",
    );
  }
  expect(keys).toHaveLength(4);
  expect(new Set(keys).size).toBe(1);
  expect(
    (await getPool().query("SELECT status,attempt_count FROM messages"))
      .rows[0],
  ).toEqual({ status: "failed", attempt_count: 4 });
});
it("recovers a five-minute lease and respects pause/resume", async () => {
  const id = await queued(1);
  await claimBatch();
  await getPool().query(
    "UPDATE messages SET claimed_at=now()-interval '10 minutes',lease_expires_at=now()-interval '5 minutes'",
  );
  await changePause(id, true);
  expect(await claimBatch()).toHaveLength(0);
  await changePause(id, false);
  expect(await claimBatch()).toHaveLength(1);
});

it("coordinates provider pacing across database sessions", async () => {
  const a = await getPool().connect();
  const b = await getPool().connect();
  try {
    const results = await Promise.all([
      takeProviderSlot(a),
      takeProviderSlot(b),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  } finally {
    a.release();
    b.release();
  }
});
it("closes remaining queued rows on fatal configuration errors", async () => {
  const id = await queued(3);
  await processQueue(async () => {
    throw new SendError("invalid_api_key", 401, "Invalid API key");
  });
  expect(
    (await getPool().query("SELECT status FROM campaigns WHERE id=$1", [id]))
      .rows[0].status,
  ).toBe("failed");
  expect(
    (
      await getPool().query(
        "SELECT count(*)::int AS n FROM messages WHERE status IN ('queued','sending')",
      )
    ).rows[0].n,
  ).toBe(0);
});
