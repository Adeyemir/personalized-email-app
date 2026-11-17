import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { readJson } from "@/lib/http";
import { resourceId, contactEdit } from "@/lib/validation/common";
import { editContact, deleteContact } from "@/lib/contacts/service";
export const PATCH = ownerRoute(async (req) =>
  NextResponse.json(
    await editContact(resourceId(req), await readJson(req, contactEdit)),
  ),
);
export const DELETE = ownerRoute(async (req) =>
  NextResponse.json(await deleteContact(resourceId(req))),
);
