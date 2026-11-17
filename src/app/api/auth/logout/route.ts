import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { getEnv } from "@/lib/env";
import { cookieName, cookieOptions } from "@/lib/auth/session";
export const POST = ownerRoute(async () => {
  const response = NextResponse.json({ ok: true });
  const production = getEnv().NODE_ENV === "production";
  response.cookies.set(cookieName(production), "", {
    ...cookieOptions(production),
    maxAge: 0,
  });
  return response;
});
