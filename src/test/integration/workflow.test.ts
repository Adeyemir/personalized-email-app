import { it, expect, vi, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { databaseTests } from "../database";
import { signSession, cookieName } from "@/lib/auth/session";
import { sessionConfig } from "@/lib/auth/server";
import { POST as importRoute } from "@/app/api/contacts/import/route";
import { POST as createRoute } from "@/app/api/campaigns/route";
import { POST as testRoute } from "@/app/api/campaigns/[id]/test/route";
import { GET as summaryRoute } from "@/app/api/campaigns/[id]/send-summary/route";
import { POST as sendRoute } from "@/app/api/campaigns/[id]/send/route";
import { POST as processRoute } from "@/app/api/queue/process-now/route";
import { POST as webhookRoute } from "@/app/api/webhooks/resend/route";
import { GET as detailRoute } from "@/app/api/campaigns/[id]/route";
import { POST as unsubscribeRoute } from "@/app/api/unsubscribe/[token]/route";
import UnsubscribePage from "@/app/unsubscribe/[token]/page";
import { signedHeaders } from "../fixtures/webhook";
import { getPool } from "@/db/client";
import { activeCount } from "@/lib/contacts/service";
import { testEnv } from "../fixtures/env";
databaseTests();
afterEach(() => {
  vi.unstubAllGlobals();
});
it("imports, previews, drafts, tests, queues, delivers and unsubscribes through authenticated handlers", async () => {
  const token = await signSession(sessionConfig());
  const cookie = `${cookieName(false)}=${token}`;
  function request(
    path: string,
    method = "GET",
    body?: BodyInit,
    headers: Record<string, string> = {},
  ) {
    return new NextRequest(testEnv.APP_URL + path, {
      method,
      body,
      headers: { Origin: testEnv.APP_URL, Cookie: cookie, ...headers },
    });
  }
  function file(dryRun: boolean, confirmation?: string) {
    const f = new FormData();
    f.set(
      "file",
      new File(["email,first_name\na@example.test,Alice"], "contacts.csv", {
        type: "text/csv",
      }),
    );
    f.set("dryRun", String(dryRun));
    f.set("consent", "true");
    if (confirmation) f.set("confirmation", confirmation);
    return f;
  }
  const preview = await importRoute(
    request("/api/contacts/import", "POST", file(true)),
  );
  expect(preview.status).toBe(200);
  const p = await preview.json();
  expect(p.valid).toBe(1);
  expect(
    (
      await importRoute(
        request("/api/contacts/import", "POST", file(false, p.confirmation)),
      )
    ).status,
  ).toBe(200);
  const create = await createRoute(
    request(
      "/api/campaigns",
      "POST",
      JSON.stringify({
        name: "Workflow",
        subject: "Hi {{first_name}}",
        body: "Hello **{{first_name}}**",
      }),
      { "Content-Type": "application/json" },
    ),
  );
  expect(create.status).toBe(201);
  const { id } = await create.json();
  const path = `/api/campaigns/${id}`;
  const outbound: {
    to: string[];
    subject: string;
    html: string;
    headers?: Record<string, string>;
  }[] = [];
  const providerId = randomUUID();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, options: RequestInit) => {
      outbound.push(JSON.parse(String(options.body)));
      return new Response(JSON.stringify({ id: providerId }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  expect((await testRoute(request(path + "/test", "POST"))).status).toBe(200);
  expect(outbound[0].to).toEqual([testEnv.ADMIN_EMAIL]);
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM messages")).rows[0]
      .n,
  ).toBe(0);
  const summary = await (
    await summaryRoute(request(path + "/send-summary"))
  ).json();
  expect(
    (
      await sendRoute(
        request(
          path + "/send",
          "POST",
          JSON.stringify({
            count: summary.count,
            version: summary.version,
            confirmed: true,
          }),
          { "Content-Type": "application/json" },
        ),
      )
    ).status,
  ).toBe(200);
  expect(outbound).toHaveLength(1);
  expect(
    (await processRoute(request("/api/queue/process-now", "POST"))).status,
  ).toBe(200);
  expect(outbound).toHaveLength(2);
  expect(outbound[1].to).toEqual(["a@example.test"]);
  expect(outbound[1].html).toContain("Alice");
  expect(outbound[1].headers?.["List-Unsubscribe-Post"]).toBe(
    "List-Unsubscribe=One-Click",
  );
  const raw = JSON.stringify({
    type: "email.delivered",
    created_at: new Date().toISOString(),
    data: { email_id: providerId },
  });
  expect(
    (
      await webhookRoute(
        new NextRequest(testEnv.APP_URL + "/api/webhooks/resend", {
          method: "POST",
          body: raw,
          headers: signedHeaders(raw, "workflow-delivered"),
        }),
      )
    ).status,
  ).toBe(200);
  const detail = await (await detailRoute(request(path))).json();
  expect(detail.stats).toMatchObject({ total: 1, delivered: 1, pending: 0 });
  const m = (await getPool().query("SELECT unsubscribe_token FROM messages"))
    .rows[0];
  await UnsubscribePage({
    params: Promise.resolve({ token: m.unsubscribe_token }),
  });
  expect(await activeCount()).toBe(1);
  expect(
    (
      await unsubscribeRoute(
        new NextRequest(
          testEnv.APP_URL + `/api/unsubscribe/${m.unsubscribe_token}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: "List-Unsubscribe=One-Click",
          },
        ),
      )
    ).status,
  ).toBe(200);
  expect(await activeCount()).toBe(0);
});
