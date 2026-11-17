import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { isAuthenticatedRequest } from "@/lib/auth/server";
import { isPublicRoute } from "@/lib/auth/access";
import { contentSecurityPolicy } from "@/lib/security/headers";

export async function proxy(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const csp = contentSecurityPolicy(nonce, getEnv().NODE_ENV === "production");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  let response: NextResponse;
  if (
    !isPublicRoute(request.nextUrl.pathname) &&
    !(await isAuthenticatedRequest(request))
  ) {
    response = request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json(
          { error: "Authentication required." },
          { status: 401 },
        )
      : NextResponse.redirect(new URL("/login", request.url));
  } else response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static/|_next/image|favicon.ico).*)"],
};
