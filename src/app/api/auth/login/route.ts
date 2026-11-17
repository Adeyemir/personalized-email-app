import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { assertOrigin } from "@/lib/security/origin";
import { apiError, HttpError, readJson } from "@/lib/http";
import { limitLogin } from "@/lib/auth/rate-limit";
import { verifyCredentials } from "@/lib/auth/password";
import { signSession, cookieName, cookieOptions } from "@/lib/auth/session";
import { sessionConfig } from "@/lib/auth/server";

export const runtime = "nodejs";
const input = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    password: z
      .string()
      .min(1)
      .max(72)
      .refine((v) => Buffer.byteLength(v, "utf8") <= 72),
  })
  .strict();
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    await limitLogin(request);
    const { email, password } = await readJson(request, input);
    if (!(await verifyCredentials(email, password)))
      throw new HttpError(401, "Invalid email or password.");
    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    const production = getEnv().NODE_ENV === "production";
    response.cookies.set(
      cookieName(production),
      await signSession(sessionConfig()),
      cookieOptions(production),
    );
    return response;
  } catch (error) {
    return apiError(error);
  }
}
