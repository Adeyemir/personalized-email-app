import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { changePause } from "@/lib/queue/enqueue";
export const POST = ownerRoute(async (r) =>
  NextResponse.json(await changePause(resourceId(r), false)),
);
