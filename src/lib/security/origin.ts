import "server-only";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
export function assertOrigin(
  request: Request,
  expected = getEnv().APP_URL,
): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(expected).origin)
    throw new HttpError(403, "Request origin is not allowed.");
}
