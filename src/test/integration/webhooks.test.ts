import { it, expect } from "vitest";
import { databaseTests } from "../database";
import { randomUUID } from "node:crypto";
import { addContact } from "@/lib/contacts/service";
import { createDraft } from "@/lib/campaigns/service";
import { enqueue } from "@/lib/queue/enqueue";
import { processQueue } from "@/lib/queue/process";
import { getPool } from "@/db/client";
import { ingestEvent, replayPending } from "@/lib/webhooks/apply";
import type { EmailEvent } from "@/lib/webhooks/verify";
import { signedHeaders } from "../fixtures/webhook";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/webhooks/resend/route";
databaseTests();
function event(id: string, type: EmailEvent["type"]): EmailEvent {
  return { type, created_at: new Date().toISOString(), data: { email_id: id } };
}
async function setup() {
  await addContact({ email: "a@example.test", consent: true });
  const { id } = await createDraft({ name: "n", subject: "s", body: "b" });
  await enqueue(id, { count: 1, version: 1, confirmed: true });
  return randomUUID();
}
it("applies duplicate events once, keeps delivered through late sent, and suppresses complaints", async () => {
  const provider = await setup();
  await processQueue(async () => provider);
  await ingestEvent("delivered", event(provider, "email.delivered"));
  const first = (await getPool().query("SELECT delivered_at FROM messages"))
    .rows[0].delivered_at;
  await Promise.all([
    ingestEvent("delivered", event(provider, "email.delivered")),
    ingestEvent("late-sent", event(provider, "email.sent")),
  ]);
  expect(
    (await getPool().query("SELECT status,delivered_at FROM messages")).rows[0],
  ).toEqual({ status: "delivered", delivered_at: first });
  await ingestEvent("complaint", event(provider, "email.complained"));
  await ingestEvent("late-delivery", event(provider, "email.delivered"));
  expect(
    (await getPool().query("SELECT status FROM contacts")).rows[0].status,
  ).toBe("complained");
  expect(
    (await getPool().query("SELECT status FROM messages")).rows[0].status,
  ).toBe("complained");
});
it("retains early unmatched events and applies them after provider id is persisted", async () => {
  const provider = await setup();
  await ingestEvent("early", event(provider, "email.delivered"));
  expect(
    (await getPool().query("SELECT processed_at FROM webhook_events")).rows[0]
      .processed_at,
  ).toBeNull();
  await processQueue(async () => provider);
  await replayPending();
  expect(
    (await getPool().query("SELECT status FROM messages")).rows[0].status,
  ).toBe("delivered");
});
it("hard bounces suppress contacts and preserve the provider reason", async () => {
  const provider = await setup();
  await processQueue(async () => provider);
  const e = event(provider, "email.bounced");
  e.data.bounce = { type: "Permanent", message: "Mailbox does not exist" };
  await ingestEvent("bounce", e);
  expect(
    (await getPool().query("SELECT status FROM contacts")).rows[0].status,
  ).toBe("bounced");
  expect(
    (await getPool().query("SELECT error FROM messages")).rows[0].error,
  ).toBe("Mailbox does not exist");
});
it("rejects forged requests without writing an inbox event", async () => {
  const response = await POST(
    new NextRequest("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      body: "{}",
    }),
  );
  expect(response.status).toBe(400);
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM webhook_events"))
      .rows[0].n,
  ).toBe(0);
});
it("handles real signed HTTP payloads idempotently", async () => {
  const provider = await setup();
  await processQueue(async () => provider);
  const raw = JSON.stringify(event(provider, "email.delivered"));
  for (let i = 0; i < 2; i++) {
    const response = await POST(
      new NextRequest("http://localhost:3000/api/webhooks/resend", {
        method: "POST",
        headers: signedHeaders(raw, "http-event"),
        body: raw,
      }),
    );
    expect(response.status).toBe(200);
  }
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM webhook_events"))
      .rows[0].n,
  ).toBe(1);
});
