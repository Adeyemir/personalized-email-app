import "server-only";
import { Resend, type CreateEmailOptions } from "resend";
import { getEnv } from "@/lib/env";
export class SendError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
export type Sender = (
  payload: CreateEmailOptions,
  key: string,
) => Promise<string>;
export const sendEmail: Sender = async (payload, key) => {
  if (process.env.VERCEL_ENV === "preview")
    throw new SendError(
      "preview_disabled",
      403,
      "Email sending is disabled on preview deployments.",
    );
  const client = new Resend(getEnv().RESEND_API_KEY);
  const result = await client.emails.send(payload, {
    idempotencyKey: key,
    signal: AbortSignal.timeout(8000),
  });
  if (result.error)
    throw new SendError(
      result.error.name,
      result.error.statusCode ?? 500,
      result.error.message.slice(0, 1000),
      Number(result.headers?.["retry-after"]) || undefined,
    );
  if (!result.data?.id)
    throw new SendError(
      "missing_provider_id",
      503,
      "Provider did not return a message identifier.",
    );
  return result.data.id;
};
