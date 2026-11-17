import "server-only";
import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { constantTimeEqual } from "@/lib/security/secrets";

export const SESSION_SECONDS = 8 * 60 * 60;
export type SessionConfig = { secret: string; credentialVersion: string };
export function credentialVersion(
  secret: string,
  email: string,
  passwordHash: string,
): string {
  return createHmac("sha256", secret)
    .update(JSON.stringify([email, passwordHash]))
    .digest("hex");
}
export function cookieName(production: boolean) {
  return production ? "__Host-irgbs-session" : "irgbs-session-dev";
}
export function cookieOptions(production: boolean) {
  return {
    httpOnly: true,
    secure: production,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_SECONDS,
  };
}
export async function signSession(
  config: SessionConfig,
  now = new Date(),
): Promise<string> {
  return new SignJWT({ credentialVersion: config.credentialVersion })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject("owner")
    .setIssuer("irgbs-session")
    .setAudience("irgbs-owner")
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(now.getTime() / 1000) + SESSION_SECONDS)
    .sign(new TextEncoder().encode(config.secret));
}
const claims = z.object({
  sub: z.literal("owner"),
  credentialVersion: z.string().length(64),
  iat: z.number(),
  exp: z.number(),
});
export async function verifySession(
  token: string | undefined,
  config: SessionConfig,
  now = new Date(),
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  try {
    const { payload, protectedHeader } = await jwtVerify(
      token,
      new TextEncoder().encode(config.secret),
      {
        algorithms: ["HS256"],
        issuer: "irgbs-session",
        audience: "irgbs-owner",
        currentDate: now,
        requiredClaims: ["sub", "iat", "exp"],
        maxTokenAge: SESSION_SECONDS,
      },
    );
    const parsed = claims.safeParse(payload);
    return (
      protectedHeader.typ === "JWT" &&
      parsed.success &&
      parsed.data.iat <= Math.floor(now.getTime() / 1000) &&
      parsed.data.exp - parsed.data.iat === SESSION_SECONDS &&
      constantTimeEqual(parsed.data.credentialVersion, config.credentialVersion)
    );
  } catch {
    return false;
  }
}
