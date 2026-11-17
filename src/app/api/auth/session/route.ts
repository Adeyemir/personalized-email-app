import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
export const GET = ownerRoute(async () => NextResponse.json({ owner: true }));
