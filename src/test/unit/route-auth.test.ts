import { it, expect } from "vitest";
import { NextRequest } from "next/server";
import { signSession, cookieName } from "@/lib/auth/session";
import { sessionConfig } from "@/lib/auth/server";
import { POST as queue } from "@/app/api/queue/process/route";
const id = "00000000-0000-4000-8000-000000000001";
const routes = [
  ["contacts", ["GET", "POST"], () => import("../../app/api/contacts/route")],
  [
    "contacts/[id]",
    ["PATCH", "DELETE"],
    () => import("../../app/api/contacts/[id]/route"),
  ],
  [
    "contacts/import",
    ["POST"],
    () => import("../../app/api/contacts/import/route"),
  ],
  ["campaigns", ["GET", "POST"], () => import("../../app/api/campaigns/route")],
  [
    "campaigns/[id]",
    ["GET", "PATCH", "DELETE"],
    () => import("../../app/api/campaigns/[id]/route"),
  ],
  [
    "campaigns/[id]/test",
    ["POST"],
    () => import("../../app/api/campaigns/[id]/test/route"),
  ],
  [
    "campaigns/[id]/preview",
    ["POST"],
    () => import("../../app/api/campaigns/[id]/preview/route"),
  ],
  [
    "campaigns/[id]/send-summary",
    ["GET"],
    () => import("../../app/api/campaigns/[id]/send-summary/route"),
  ],
  [
    "campaigns/[id]/send",
    ["POST"],
    () => import("../../app/api/campaigns/[id]/send/route"),
  ],
  [
    "campaigns/[id]/pause",
    ["POST"],
    () => import("../../app/api/campaigns/[id]/pause/route"),
  ],
  [
    "campaigns/[id]/resume",
    ["POST"],
    () => import("../../app/api/campaigns/[id]/resume/route"),
  ],
  [
    "campaigns/[id]/messages",
    ["GET"],
    () => import("../../app/api/campaigns/[id]/messages/route"),
  ],
  ["dashboard", ["GET"], () => import("../../app/api/dashboard/route")],
  [
    "queue/process-now",
    ["POST"],
    () => import("../../app/api/queue/process-now/route"),
  ],
] as const;
for (const [path, methods, load] of routes) {
  it(`checks auth and origin in /api/${path} handlers even without proxy`, async () => {
    const route = (await load()) as unknown as Record<
      string,
      (r: NextRequest) => Promise<Response>
    >;
    const token = await signSession(sessionConfig());
    for (const method of methods) {
      const url = "http://localhost:3000/api/" + path.replace("[id]", id);
      expect(
        (await route[method](new NextRequest(url, { method }))).status,
      ).toBe(401);
      if (method !== "GET") {
        expect(
          (
            await route[method](
              new NextRequest(url, {
                method,
                headers: { Cookie: `${cookieName(false)}=${token}` },
              }),
            )
          ).status,
        ).toBe(403);
      }
    }
  });
}
it("rejects a missing or wrong queue secret without doing work", async () => {
  for (const authorization of ["", "Bearer forged"])
    expect(
      (
        await queue(
          new NextRequest("http://localhost:3000/api/queue/process", {
            method: "POST",
            headers: { authorization },
          }),
        )
      ).status,
    ).toBe(401);
});
