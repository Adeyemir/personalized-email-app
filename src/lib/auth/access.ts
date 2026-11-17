// Explicit exceptions only. Every handler remains responsible for its own credentials.
export function isPublicRoute(path: string): boolean {
  return (
    path === "/login" ||
    path === "/api/auth/login" ||
    path === "/api/webhooks/resend" ||
    path === "/api/queue/process" ||
    /^\/unsubscribe\/[A-Za-z0-9_-]{43,64}$/.test(path) ||
    /^\/api\/unsubscribe\/[A-Za-z0-9_-]{43,64}$/.test(path)
  );
}
