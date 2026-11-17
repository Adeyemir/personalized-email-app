import { describe, it, expect } from "vitest";
import { SignJWT } from "jose";
import {
  credentialVersion,
  signSession,
  verifySession,
  cookieOptions,
  cookieName,
  SESSION_SECONDS,
} from "@/lib/auth/session";
import { testEnv } from "../fixtures/env";
const config = {
  secret: testEnv.SESSION_SECRET,
  credentialVersion: credentialVersion(
    testEnv.SESSION_SECRET,
    testEnv.ADMIN_EMAIL,
    testEnv.ADMIN_PASSWORD_HASH,
  ),
};
describe("signed owner sessions", () => {
  it("accepts valid sessions and rejects changed signatures", async () => {
    const token = await signSession(config);
    expect(await verifySession(token, config)).toBe(true);
    const [head, payload, signature] = token.split(".");
    expect(
      await verifySession(
        `${head}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`,
        config,
      ),
    ).toBe(false);
    expect(await verifySession(undefined, config)).toBe(false);
  });
  it("expires at eight hours and rejects future-issued sessions", async () => {
    const now = new Date();
    const token = await signSession(config, now);
    expect(
      await verifySession(
        token,
        config,
        new Date(now.getTime() + SESSION_SECONDS * 1000),
      ),
    ).toBe(false);
    expect(
      await verifySession(token, config, new Date(now.getTime() - 60_000)),
    ).toBe(false);
  });
  it("invalidates sessions on password, email, or signing key rotation", async () => {
    const token = await signSession(config);
    expect(
      await verifySession(token, {
        ...config,
        secret: "changed-signing-secret-that-is-long-enough",
      }),
    ).toBe(false);
    expect(
      await verifySession(token, {
        ...config,
        credentialVersion: credentialVersion(
          config.secret,
          testEnv.ADMIN_EMAIL,
          "new-hash",
        ),
      }),
    ).toBe(false);
    expect(
      await verifySession(token, {
        ...config,
        credentialVersion: credentialVersion(
          config.secret,
          "changed@example.test",
          testEnv.ADMIN_PASSWORD_HASH,
        ),
      }),
    ).toBe(false);
  });
  it("rejects a validly signed token for a different audience", async () => {
    const token = await new SignJWT({
      credentialVersion: config.credentialVersion,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject("owner")
      .setIssuer("irgbs-session")
      .setAudience("other-app")
      .setIssuedAt()
      .setExpirationTime("8h")
      .sign(new TextEncoder().encode(config.secret));
    expect(await verifySession(token, config)).toBe(false);
  });
  it("sets production cookie security flags and __Host scope", () => {
    expect(cookieName(true)).toMatch(/^__Host-/);
    expect(cookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_SECONDS,
    });
    expect(cookieOptions(true)).not.toHaveProperty("domain");
  });
});
