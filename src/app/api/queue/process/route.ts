import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { constantTimeEqual } from "@/lib/security/secrets";
import { apiError, HttpError } from "@/lib/http";
import { processQueue } from "@/lib/queue/process";
export const maxDuration = 60;
export const runtime = "nodejs";
export async function POST(r: NextRequest) {
  try {
    const header = z
      .string()
      .max(600)
      .safeParse(r.headers.get("authorization"));
    if (
      !header.success ||
      !constantTimeEqual(header.data, `Bearer ${getEnv().QUEUE_SECRET}`)
    )
      throw new HttpError(401, "Invalid queue credentials.");
    return NextResponse.json(await processQueue(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return apiError(e);
  }
}
