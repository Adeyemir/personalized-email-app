import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { getCampaign } from "@/lib/campaigns/service";
import { emailContent } from "@/lib/email/content";
import { getEnv } from "@/lib/env";
export const POST = ownerRoute(async (r) =>
  NextResponse.json(
    await emailContent(
      await getCampaign(resourceId(r)),
      "Alex",
      getEnv().POSTAL_ADDRESS,
      getEnv().APP_NAME,
    ),
  ),
);
