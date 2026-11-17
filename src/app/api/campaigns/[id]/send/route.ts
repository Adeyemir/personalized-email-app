import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { resourceId } from "@/lib/validation/common";
import { enqueue, confirmationInput } from "@/lib/queue/enqueue";
import { readJson } from "@/lib/http";
export const POST = ownerRoute(async (r) =>
  NextResponse.json(
    await enqueue(resourceId(r), await readJson(r, confirmationInput)),
  ),
);
