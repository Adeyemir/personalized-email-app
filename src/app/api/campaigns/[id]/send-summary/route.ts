import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { sendSummary } from "@/lib/queue/enqueue";
export const GET = ownerRoute(async (r) =>
  NextResponse.json(await sendSummary(resourceId(r))),
);
