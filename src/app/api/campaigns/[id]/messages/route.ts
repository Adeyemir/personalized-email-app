import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { recipientList } from "@/lib/campaigns/stats";
export const GET = ownerRoute(async (r) =>
  NextResponse.json(
    await recipientList(
      resourceId(r),
      Object.fromEntries(r.nextUrl.searchParams),
    ),
  ),
);
