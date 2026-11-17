import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { databaseTests } from "../database";
import {
  createDraft,
  getCampaign,
  updateDraft,
  sendTest,
} from "@/lib/campaigns/service";
import { legacyDocument, documentText } from "@/lib/email/document";
import { emailContent } from "@/lib/email/content";
import { addContact } from "@/lib/contacts/service";
import { enqueue, sendSummary } from "@/lib/queue/enqueue";
import { processQueue } from "@/lib/queue/process";
import { getPool } from "@/db/client";
import { POST as createRoute } from "@/app/api/campaigns/route";
import { sessionConfig } from "@/lib/auth/server";
import { signSession, cookieName } from "@/lib/auth/session";
import { testEnv } from "../fixtures/env";

databaseTests();
it("saves and reloads visual formatting and preserves it through legacy metadata edits", async () => {
  const document = legacyDocument(
    "Hello **{{first_name}}** and *welcome*.\n\n[Read more](https://example.test/)",
  );
  const body = documentText(document);
  const { id } = await createDraft({
    name: "Visual",
    subject: "Welcome",
    body,
    document,
  });
  expect((await getCampaign(id)).body_document).toEqual(document);
  await updateDraft(id, {
    name: "Renamed",
    subject: "Welcome",
    body,
    version: 1,
  });
  const c = await getCampaign(id);
  expect(c.body_document).toEqual(document);
  const output = await emailContent(c, "Alex", "Address", "Workspace");
  expect(output.html).toContain("<strong>Alex</strong>");
  expect(output.html).toContain("<em>welcome</em>");
  expect(output.text).toContain("Read more (https://example.test/)");
  expect(output.text).not.toContain("**");
});
it("keeps old drafts readable and upgrades them safely when the owner saves visually", async () => {
  const body = "Hello **there**";
  const { id } = await createDraft({ name: "Old", subject: "Subject", body });
  expect((await getCampaign(id)).body_document).toBeNull();
  expect(
    (await emailContent(await getCampaign(id), "Alex", "Address", "Brand"))
      .html,
  ).toContain("<strong>there</strong>");
  const document = legacyDocument(body);
  await updateDraft(id, {
    name: "Old",
    subject: "Subject",
    body: documentText(document),
    document,
    version: 1,
  });
  expect((await getCampaign(id)).body).toBe("Hello there");
  expect(
    (await emailContent(await getCampaign(id), "Alex", "Address", "Brand"))
      .html,
  ).toContain("<strong>there</strong>");
});
it("sends the same formatting through test and queued paths without inline sends or raw HTML", async () => {
  const document = legacyDocument(
    "Hello **{{first_name}}**\n\nA *short* update.",
  );
  const { id } = await createDraft({
    name: "Visual",
    subject: "Subject",
    body: documentText(document),
    document,
  });
  await sendTest(id, async (payload) => {
    expect(payload.html).toContain("<strong>Alex</strong>");
    expect(payload.html).toContain("<em>short</em>");
    return "test";
  });
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM messages")).rows[0]
      .n,
  ).toBe(0);
  await addContact({
    email: "owner@example.test",
    first_name: "<script>bad()</script>",
    consent: true,
  });
  const summary = await sendSummary(id);
  await enqueue(id, {
    count: summary.count,
    version: summary.version,
    confirmation: summary.confirmation,
    confirmed: true,
  });
  let sends = 0;
  await processQueue(async (payload, key) => {
    sends++;
    expect(payload.html).toContain("<strong>&lt;script&gt;");
    expect(payload.html).not.toContain("<script>");
    expect(payload.html).toContain("Unsubscribe");
    expect(payload.text).not.toContain("**");
    return key;
  });
  expect(sends).toBe(1);
  await expect(
    updateDraft(id, { name: "Changed", subject: "s", body: "x", version: 1 }),
  ).rejects.toMatchObject({ status: 409 });
});
it("rejects a forged rich document and mismatched text through the authenticated route", async () => {
  const token = await signSession(sessionConfig());
  const headers = {
    Cookie: `${cookieName(false)}=${token}`,
    Origin: testEnv.APP_URL,
    "Content-Type": "application/json",
  };
  for (const document of [
    { type: "doc", content: [{ type: "script", text: "bad()" }] },
    legacyDocument("Different"),
  ]) {
    const response = await createRoute(
      new NextRequest(testEnv.APP_URL + "/api/campaigns", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "Bad",
          subject: "Subject",
          body: "Message",
          document,
        }),
      }),
    );
    expect(response.status).toBe(400);
  }
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM campaigns")).rows[0]
      .n,
  ).toBe(0);
});
