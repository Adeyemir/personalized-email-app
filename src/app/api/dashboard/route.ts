import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { dashboard } from "@/lib/campaigns/stats";
export const GET = ownerRoute(async () => NextResponse.json(await dashboard()));
