import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { readJson } from "@/lib/http";
import { draftUpdate } from "@/lib/campaigns/validation";
import { updateDraft, deleteDraft } from "@/lib/campaigns/service";
import { campaignDetail } from "@/lib/campaigns/stats";
export const GET = ownerRoute(async (r) =>
  NextResponse.json(await campaignDetail(resourceId(r))),
);
export const PATCH = ownerRoute(async (r) =>
  NextResponse.json(
    await updateDraft(resourceId(r), await readJson(r, draftUpdate, 2_000_000)),
  ),
);
export const DELETE = ownerRoute(async (r) =>
  NextResponse.json(await deleteDraft(resourceId(r))),
);
