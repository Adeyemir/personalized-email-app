import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import { assertOrigin } from "@/lib/security/origin";
import { contentSecurityPolicy } from "@/lib/security/headers";
import { readJson } from "@/lib/http";
import { isPublicRoute } from "@/lib/auth/access";
import { proxy } from "@/proxy";
import { GET as sessionRoute } from "@/app/api/auth/session/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { signSession, cookieName } from "@/lib/auth/session";
import { sessionConfig } from "@/lib/auth/server";
describe("origin and input boundaries", () => {
  it("rejects missing, null, suffix-matched, and cross-site origins", () => {
    for (const origin of [
      null,
      "null",
      "https://evil.test",
      "http://localhost:3000.evil.test",
    ]) {
      expect(() =>
        assertOrigin(
          new Request("http://localhost:3000/api", {
            headers: origin ? { Origin: origin } : {},
          }),
        ),
      ).toThrow();
    }
    expect(() =>
      assertOrigin(
        new Request("http://localhost:3000/api", {
          headers: { Origin: "http://localhost:3000" },
        }),
      ),
    ).not.toThrow();
  });
  it("bounds real streamed body bytes without trusting Content-Length", async () => {
    const request = new Request("http://localhost:3000", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": "1" },
      body: JSON.stringify({ value: "x".repeat(100) }),
    });
    await expect(
      readJson(request, z.object({ value: z.string() }), 32),
    ).rejects.toMatchObject({ status: 413 });
  });
  it("permits no production inline scripts or external framing", () => {
    const csp = contentSecurityPolicy("example-nonce", true);
    expect(csp).toContain("'nonce-example-nonce'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(
      csp.split(";").find((s) => s.trim().startsWith("script-src")),
    ).not.toContain("unsafe-inline");
  });
});
describe("auth in proxy and route handlers", () => {
  it.each([
    "/",
    "/contacts",
    "/api/auth/session",
    "/api/auth/logout",
    "/api/contacts",
    "/api/webhooks/unexpected",
    "/api/queue/process-now",
  ])("protects %s", async (path) => {
    expect(isPublicRoute(path)).toBe(false);
    const response = await proxy(
      new NextRequest(`http://localhost:3000${path}`),
    );
    expect(response.status).toBe(path.startsWith("/api/") ? 401 : 307);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("uses exact public exceptions", () => {
    for (const path of [
      "/login",
      "/api/auth/login",
      "/api/queue/process",
      "/api/webhooks/resend",
      `/unsubscribe/${"a".repeat(43)}`,
      `/api/unsubscribe/${"a".repeat(43)}`,
    ])
      expect(isPublicRoute(path)).toBe(true);
    for (const path of [
      "/login/extra",
      "/api/queue/process/extra",
      "/api/webhooks/resend/fake",
      "/api/unsubscribe/short",
    ])
      expect(isPublicRoute(path)).toBe(false);
  });
  it("handlers reject requests even without the proxy", async () => {
    expect(
      (
        await sessionRoute(
          new NextRequest("http://localhost:3000/api/auth/session"),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await logoutRoute(
          new NextRequest("http://localhost:3000/api/auth/logout", {
            method: "POST",
          }),
        )
      ).status,
    ).toBe(401);
  });
  it("requires origin in an authenticated handler and clears a valid session on logout", async () => {
    const token = await signSession(sessionConfig());
    const cookie = `${cookieName(false)}=${token}`;
    expect(
      (
        await logoutRoute(
          new NextRequest("http://localhost:3000/api/auth/logout", {
            method: "POST",
            headers: { Cookie: cookie },
          }),
        )
      ).status,
    ).toBe(403);
    const response = await logoutRoute(
      new NextRequest("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "http://localhost:3000" },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
