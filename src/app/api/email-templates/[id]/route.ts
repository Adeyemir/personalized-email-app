import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerRoute } from "@/lib/auth/server";
import { removeTemplate } from "@/lib/email/assets";
export const DELETE = ownerRoute(async (request) =>
  NextResponse.json(
    await removeTemplate(
      z.uuid().parse(new URL(request.url).pathname.split("/")[3]),
    ),
  ),
);
