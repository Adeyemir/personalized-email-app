import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { processQueue } from "@/lib/queue/process";
export const maxDuration = 60;
export const runtime = "nodejs";
export const POST = ownerRoute(async () =>
  NextResponse.json(await processQueue()),
);
