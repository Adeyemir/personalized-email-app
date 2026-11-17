import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { sendTest } from "@/lib/campaigns/service";
export const POST = ownerRoute(async (r) =>
  NextResponse.json(await sendTest(resourceId(r))),
);
