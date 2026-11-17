import { it, expect } from "vitest";
import { verifyWebhook, nextStatus } from "@/lib/webhooks/verify";
import { signedHeaders } from "../fixtures/webhook";
it("verifies real Svix signatures and rejects missing, forged, altered and stale payloads", () => {
  const raw = JSON.stringify({
    type: "email.sent",
    created_at: new Date().toISOString(),
    data: { email_id: "id" },
  });
  expect(verifyWebhook(raw, signedHeaders(raw)).id).toBe("msg_test");
  expect(() => verifyWebhook(raw, new Headers())).toThrow();
  expect(() => verifyWebhook(raw + " ", signedHeaders(raw))).toThrow();
  const forged = signedHeaders(raw);
  forged.set("svix-signature", "v1,forged");
  expect(() => verifyWebhook(raw, forged)).toThrow();
  expect(() =>
    verifyWebhook(
      raw,
      signedHeaders(raw, "old", Math.floor(Date.now() / 1000) - 600),
    ),
  ).toThrow();
});
it("does not regress terminal statuses when events arrive out of order", () => {
  expect(nextStatus("delivered", "email.sent")).toBe("delivered");
  expect(nextStatus("delivered", "email.failed")).toBe("delivered");
  expect(nextStatus("delivered", "email.complained")).toBe("complained");
  expect(nextStatus("complained", "email.delivered")).toBe("complained");
  expect(nextStatus("failed", "email.delivered")).toBe("delivered");
});
