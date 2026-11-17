import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerRoute } from "@/lib/auth/server";
import { HttpError, readBytes } from "@/lib/http";
import { importContacts } from "@/lib/contacts/service";
import { consumeLimits } from "@/lib/auth/rate-limit";
export const POST = ownerRoute(async (req) => {
  const limit = await consumeLimits([{ key: "csv:owner", limit: 30 }]);
  if (!limit.allowed)
    throw new HttpError(429, "Too many uploads. Try again later.");
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data;"))
    throw new HttpError(415, "Expected a CSV form upload.");
  const raw = await readBytes(req, 1024 * 1024 + 16384);
  let form: FormData;
  try {
    form = await new Request("http://local", {
      method: "POST",
      headers: { "Content-Type": req.headers.get("content-type")! },
      body: raw,
    }).formData();
  } catch {
    throw new HttpError(400, "Invalid upload form.");
  }
  const data = z
    .object({
      consent: z.literal("true"),
      dryRun: z.enum(["true", "false"]),
      confirmation: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .strict()
    .parse(
      Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")),
    );
  const file = form.get("file");
  if (!(file instanceof File) || form.getAll("file").length !== 1)
    throw new HttpError(400, "Choose one CSV file.");
  return NextResponse.json(
    await importContacts(
      new Uint8Array(await file.arrayBuffer()),
      true,
      data.dryRun === "true",
      data.confirmation,
    ),
  );
});
