import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextRequest } from "next/server";
import { getEnv } from "@/lib/env";
import { cookieName, credentialVersion, verifySession } from "./session";
import { apiError, HttpError } from "@/lib/http";
import { assertOrigin } from "@/lib/security/origin";

export function sessionConfig() {
  const env = getEnv();
  return {
    secret: env.SESSION_SECRET,
    credentialVersion: credentialVersion(
      env.SESSION_SECRET,
      env.ADMIN_EMAIL,
      env.ADMIN_PASSWORD_HASH,
    ),
  };
}
export async function isAuthenticatedRequest(
  request: NextRequest,
): Promise<boolean> {
  return verifySession(
    request.cookies.get(cookieName(getEnv().NODE_ENV === "production"))?.value,
    sessionConfig(),
  );
}
export async function requirePageSession(): Promise<void> {
  const token = (await cookies()).get(
    cookieName(getEnv().NODE_ENV === "production"),
  )?.value;
  if (!(await verifySession(token, sessionConfig()))) redirect("/login");
}
export async function requireApiSession(request: NextRequest): Promise<void> {
  if (!(await isAuthenticatedRequest(request)))
    throw new HttpError(401, "Authentication required.");
}
export function ownerRoute(
  handler: (request: NextRequest) => Promise<Response>,
) {
  return async (request: NextRequest): Promise<Response> => {
    try {
      await requireApiSession(request);
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
        assertOrigin(request);
      const response = await handler(request);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) {
      return apiError(error);
    }
  };
}
