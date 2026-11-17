import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { listRecipientChoices } from "@/lib/contacts/service";

export const GET = ownerRoute(async (request) =>
  NextResponse.json(
    await listRecipientChoices(
      Object.fromEntries(request.nextUrl.searchParams),
    ),
  ),
);
