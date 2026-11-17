import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { databaseTests } from "../database";
import {
  addContact,
  deleteContact,
  listRecipientChoices,
} from "@/lib/contacts/service";
import { createDraft, getCampaign, updateDraft } from "@/lib/campaigns/service";
import { enqueue, sendSummary } from "@/lib/queue/enqueue";
import { processQueue } from "@/lib/queue/process";
import { getPool } from "@/db/client";
import { GET as recipientRoute } from "@/app/api/contacts/recipients/route";
import { POST as createRoute } from "@/app/api/campaigns/route";
import { PATCH as updateRoute } from "@/app/api/campaigns/[id]/route";
import { GET as summaryRoute } from "@/app/api/campaigns/[id]/send-summary/route";
import { POST as sendRoute } from "@/app/api/campaigns/[id]/send/route";
import { sessionConfig } from "@/lib/auth/server";
import { cookieName, signSession } from "@/lib/auth/session";
import { testEnv } from "../fixtures/env";

databaseTests();
const content = {
  name: "Selected recipients",
  subject: "Hello",
  body: "Hello {{first_name}}",
};
async function contact(index: number) {
  return addContact({
    email: `chosen${index}@example.test`,
    first_name: `Person ${index}`,
    consent: true,
  });
}
async function selectedDraft(ids: string[]) {
  return createDraft({
    ...content,
    recipientSelection: { mode: "selected", contactIds: ids },
  });
}
function confirmed(summary: Awaited<ReturnType<typeof sendSummary>>) {
  return {
    count: summary.count,
    version: summary.version,
    confirmation: summary.confirmation,
    confirmed: true,
  };
}

it("saves recipient choices with a draft and preserves them when an older client edits content", async () => {
  const a = await contact(1);
  const { id } = await selectedDraft([a.id]);
  await updateDraft(id, { ...content, body: "Updated", version: 1 });
  expect((await getCampaign(id)).recipient_selection).toEqual({
    mode: "selected",
    contactIds: [a.id],
  });
  expect((await sendSummary(id)).count).toBe(1);
  expect((await sendSummary(id)).version).toBe(2);
});

it("queues only selected contacts once and sends individual messages only to those contacts", async () => {
  const a = await contact(1);
  const b = await contact(2);
  await contact(3);
  const { id } = await selectedDraft([b.id, a.id]);
  const summary = await sendSummary(id);
  expect(summary).toMatchObject({ count: 2, mode: "selected", unavailable: 0 });
  expect(await enqueue(id, confirmed(summary))).toEqual({ queued: 2 });
  expect(
    (
      await getPool().query(
        "SELECT contact_id,status FROM messages ORDER BY contact_id",
      )
    ).rows,
  ).toEqual(
    [a.id, b.id].sort().map((contact_id) => ({ contact_id, status: "queued" })),
  );
  await expect(enqueue(id, confirmed(summary))).rejects.toMatchObject({
    status: 409,
  });
  const recipients: string[] = [];
  await processQueue(async (payload, key) => {
    expect(payload.to).toHaveLength(1);
    recipients.push(...(payload.to as string[]));
    return key;
  });
  expect(recipients.sort()).toEqual([
    "chosen1@example.test",
    "chosen2@example.test",
  ]);
});

it("keeps the all-active workflow compatible with existing drafts", async () => {
  await contact(1);
  await contact(2);
  const { id } = await createDraft(content);
  expect((await sendSummary(id)).count).toBe(2);
  expect(await enqueue(id, { count: 2, version: 1, confirmed: true })).toEqual({
    queued: 2,
  });
});

it("excludes suppressed, deleted and missing choices while reporting the exact eligible count", async () => {
  const a = await contact(1);
  const b = await contact(2);
  const c = await contact(3);
  await getPool().query(
    "UPDATE contacts SET status='unsubscribed',unsubscribed_at=now() WHERE id=$1",
    [b.id],
  );
  await deleteContact(c.id);
  const { id } = await selectedDraft([a.id, b.id, c.id, randomUUID()]);
  const summary = await sendSummary(id);
  expect(summary).toMatchObject({ count: 1, unavailable: 3 });
  await enqueue(id, confirmed(summary));
  expect(
    (await getPool().query("SELECT contact_id FROM messages")).rows,
  ).toEqual([{ contact_id: a.id }]);
});

it("rejects missing or forged confirmation and never accepts a client override to all contacts", async () => {
  const a = await contact(1);
  await contact(2);
  const { id } = await selectedDraft([a.id]);
  await expect(
    enqueue(id, { count: 1, version: 1, confirmed: true }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    enqueue(id, {
      count: 1,
      version: 1,
      confirmed: true,
      confirmation: "0".repeat(64),
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    enqueue(id, {
      ...confirmed(await sendSummary(id)),
      recipientSelection: { mode: "all" },
    }),
  ).rejects.toThrow();
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM messages")).rows[0]
      .n,
  ).toBe(0);
  expect((await getCampaign(id)).status).toBe("draft");
});

it("requires fresh confirmation when the recipient identities change even if the total stays the same", async () => {
  const a = await contact(1);
  const { id } = await createDraft(content);
  const summary = await sendSummary(id);
  await deleteContact(a.id);
  await contact(2);
  expect((await sendSummary(id)).count).toBe(summary.count);
  await expect(enqueue(id, confirmed(summary))).rejects.toMatchObject({
    status: 409,
  });
});

it("checks suppression after confirmation and immediately before selected recipients are sent", async () => {
  const a = await contact(1);
  const { id } = await selectedDraft([a.id]);
  const summary = await sendSummary(id);
  await getPool().query(
    "UPDATE contacts SET status='bounced',bounced_at=now() WHERE id=$1",
    [a.id],
  );
  await expect(enqueue(id, confirmed(summary))).rejects.toMatchObject({
    status: 409,
  });
  expect((await sendSummary(id)).count).toBe(0);
  const b = await contact(2);
  await updateDraft(id, {
    ...content,
    recipientSelection: { mode: "selected", contactIds: [b.id] },
    version: 1,
  });
  await enqueue(id, confirmed(await sendSummary(id)));
  await getPool().query(
    "UPDATE contacts SET status='unsubscribed',unsubscribed_at=now() WHERE id=$1",
    [b.id],
  );
  let sent = 0;
  await processQueue(async () => {
    sent++;
    return "unexpected";
  });
  expect(sent).toBe(0);
  expect(
    (await getPool().query("SELECT status FROM messages")).rows[0].status,
  ).toBe("suppressed");
});

it("searches and paginates only eligible contacts, including permanent suppression evidence", async () => {
  for (let i = 0; i < 30; i++) await contact(i);
  await getPool().query("UPDATE contacts SET bounced_at=now() WHERE email=$1", [
    "chosen0@example.test",
  ]);
  await getPool().query(
    "UPDATE contacts SET status='complained',complained_at=now() WHERE email=$1",
    ["chosen1@example.test"],
  );
  expect(await listRecipientChoices({})).toMatchObject({ total: 28, page: 1 });
  expect((await listRecipientChoices({ page: 2 })).rows).toHaveLength(3);
  expect(
    (await listRecipientChoices({ search: "chosen2@" })).rows,
  ).toHaveLength(1);
  expect((await listRecipientChoices({ search: "%" })).total).toBe(0);
});

it("protects the picker and runs selected-recipient confirmation through authenticated handlers", async () => {
  expect(
    (
      await recipientRoute(
        new NextRequest(testEnv.APP_URL + "/api/contacts/recipients"),
      )
    ).status,
  ).toBe(401);
  const token = await signSession(sessionConfig());
  const cookie = `${cookieName(false)}=${token}`;
  function request(
    path: string,
    method = "GET",
    body?: unknown,
    origin = testEnv.APP_URL,
  ) {
    return new NextRequest(testEnv.APP_URL + path, {
      method,
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  const a = await contact(1);
  await contact(2);
  const picker = await recipientRoute(
    request("/api/contacts/recipients?search=chosen1"),
  );
  expect((await picker.json()).rows.map((r: { id: string }) => r.id)).toEqual([
    a.id,
  ]);
  const create = await createRoute(
    request("/api/campaigns", "POST", {
      ...content,
      recipientSelection: { mode: "selected", contactIds: [a.id] },
    }),
  );
  expect(create.status).toBe(201);
  const { id } = await create.json();
  expect(
    (
      await updateRoute(
        request(
          `/api/campaigns/${id}`,
          "PATCH",
          { ...content, version: 1 },
          "https://wrong.example",
        ),
      )
    ).status,
  ).toBe(403);
  const summary = await (
    await summaryRoute(request(`/api/campaigns/${id}/send-summary`))
  ).json();
  expect(summary.count).toBe(1);
  expect(
    (
      await sendRoute(
        request(`/api/campaigns/${id}/send`, "POST", confirmed(summary)),
      )
    ).status,
  ).toBe(200);
  expect(
    (await getPool().query("SELECT contact_id FROM messages")).rows,
  ).toEqual([{ contact_id: a.id }]);
});
