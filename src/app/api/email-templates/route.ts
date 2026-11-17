import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { readJson } from "@/lib/http";
import { templateInput } from "@/lib/email/design";
import { listTemplates, saveTemplate } from "@/lib/email/assets";
export const GET = ownerRoute(async () =>
  NextResponse.json({ rows: await listTemplates() }),
);
export const POST = ownerRoute(async (request) =>
  NextResponse.json(
    await saveTemplate(await readJson(request, templateInput, 16384)),
    { status: 201 },
  ),
);
