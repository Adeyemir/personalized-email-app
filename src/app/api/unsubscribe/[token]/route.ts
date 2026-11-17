import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { unsubscribe } from "@/lib/unsubscribe";
import { readBytes, apiError, HttpError } from "@/lib/http";
export async function POST(r: NextRequest) {
  try {
    if (
      r.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
    )
      throw new HttpError(415, "Expected a one-click form.");
    const form = new URLSearchParams(
      new TextDecoder().decode(await readBytes(r, 512)),
    );
    z.object({ "List-Unsubscribe": z.literal("One-Click") })
      .strict()
      .parse(Object.fromEntries(form));
    await unsubscribe(r.nextUrl.pathname.split("/")[3]);
    return new NextResponse(
      "You are unsubscribed. No further emails will be sent.",
      {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex",
        },
      },
    );
  } catch (e) {
    return apiError(e);
  }
}
