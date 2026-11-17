import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { readJson } from "@/lib/http";
import { contactInput } from "@/lib/validation/common";
import { listContacts, addContact } from "@/lib/contacts/service";
export const GET = ownerRoute(async (req) =>
  NextResponse.json(
    await listContacts(Object.fromEntries(req.nextUrl.searchParams)),
  ),
);
export const POST = ownerRoute(async (req) =>
  NextResponse.json(await addContact(await readJson(req, contactInput)), {
    status: 201,
  }),
);
