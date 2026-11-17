import "server-only";
import { z } from "zod";
import { Resend } from "resend";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
export const eventTypes = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.bounced",
  "email.complained",
  "email.failed",
  "email.suppressed",
] as const;
export const eventSchema = z
  .object({
    type: z.enum(eventTypes),
    created_at: z.iso.datetime({ offset: true }),
    data: z
      .object({
        email_id: z.string().min(1).max(200),
        created_at: z.string().max(100).optional(),
        bounce: z
          .object({
            message: z.string().max(4000),
            type: z.string().max(100).optional(),
            subType: z.string().max(100).optional(),
          })
          .passthrough()
          .optional(),
        failed: z
          .object({ reason: z.string().max(4000) })
          .passthrough()
          .optional(),
        suppressed: z
          .object({
            message: z.string().max(4000),
            type: z.string().max(100).optional(),
          })
          .passthrough()
          .optional(),
        tags: z.record(z.string(), z.string()).optional(),
      })
      .passthrough(),
  })
  .passthrough();
export type EmailEvent = z.infer<typeof eventSchema>;
export function verifyWebhook(raw: string, headers: Headers) {
  const env = getEnv();
  const h = z
    .object({
      id: z.string().min(1).max(256),
      timestamp: z.string().regex(/^\d{1,15}$/),
      signature: z.string().min(1).max(2048),
    })
    .safeParse({
      id: headers.get("svix-id"),
      timestamp: headers.get("svix-timestamp"),
      signature: headers.get("svix-signature"),
    });
  if (!h.success) throw new HttpError(400, "Invalid webhook signature.");
  let verified: unknown;
  try {
    verified = new Resend(env.RESEND_API_KEY).webhooks.verify({
      payload: raw,
      headers: h.data,
      webhookSecret: env.RESEND_WEBHOOK_SECRET,
    });
  } catch {
    throw new HttpError(400, "Invalid webhook signature.");
  }
  return { id: h.data.id, payload: verified };
}
export function nextStatus(current: string, type: EmailEvent["type"]): string {
  if (current === "complained" || type === "email.complained")
    return "complained";
  if (current === "bounced" || type === "email.bounced") return "bounced";
  if (current === "suppressed" || type === "email.suppressed")
    return "suppressed";
  if (current === "delivered" || type === "email.delivered") return "delivered";
  if (type === "email.failed") return "failed";
  if (type === "email.sent" && ["queued", "sending", "sent"].includes(current))
    return "sent";
  return current;
}
