import { NextRequest, NextResponse } from "next/server";
import { apiError, readBytes } from "@/lib/http";
import { verifyWebhook, eventSchema } from "@/lib/webhooks/verify";
import { ingestEvent } from "@/lib/webhooks/apply";
export const runtime = "nodejs";
export async function POST(r: NextRequest) {
  try {
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(
      await readBytes(r, 256 * 1024),
    );
    const verified = verifyWebhook(raw, r.headers);
    const parsed = eventSchema.safeParse(verified.payload);
    if (!parsed.success) {
      const type = (verified.payload as { type?: unknown })?.type;
      if (typeof type === "string" && !type.startsWith("email."))
        return NextResponse.json({ ignored: true });
      return apiError(parsed.error);
    }
    return NextResponse.json(await ingestEvent(verified.id, parsed.data));
  } catch (e) {
    return apiError(e);
  }
}
