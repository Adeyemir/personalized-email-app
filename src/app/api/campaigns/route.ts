import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { readJson } from "@/lib/http";
import { campaignInput } from "@/lib/campaigns/validation";
import { createDraft, listCampaigns } from "@/lib/campaigns/service";
export const GET = ownerRoute(async (r) =>
  NextResponse.json(
    await listCampaigns(Object.fromEntries(r.nextUrl.searchParams)),
  ),
);
export const POST = ownerRoute(async (r) =>
  NextResponse.json(
    await createDraft(await readJson(r, campaignInput, 2_000_000)),
    { status: 201 },
  ),
);
