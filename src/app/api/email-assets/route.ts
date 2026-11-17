import { NextResponse } from "next/server";
import { ownerRoute } from "@/lib/auth/server";
import { HttpError, readBytes } from "@/lib/http";
import { listImages, uploadImage } from "@/lib/email/assets";
import { MAX_UPLOAD_BYTES } from "@/lib/email/design";
import { consumeLimits } from "@/lib/auth/rate-limit";
export const runtime = "nodejs";
export const GET = ownerRoute(async () =>
  NextResponse.json({ rows: await listImages() }),
);
export const POST = ownerRoute(async (request) => {
  if (
    !(await consumeLimits([{ key: "images:owner", limit: 30 }], 3600)).allowed
  )
    throw new HttpError(429, "Image upload limit reached. Try again later.");
  const type = request.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data;"))
    throw new HttpError(415, "Choose an image to upload.");
  const bytes = await readBytes(request, MAX_UPLOAD_BYTES + 16384);
  let form: FormData;
  try {
    form = await new Request("http://local", {
      method: "POST",
      headers: { "Content-Type": type },
      body: bytes,
    }).formData();
  } catch {
    throw new HttpError(400, "Invalid image upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || [...form.keys()].length !== 1)
    throw new HttpError(400, "Choose one PNG or JPEG image.");
  return NextResponse.json(
    await uploadImage(
      new Uint8Array(await file.arrayBuffer()),
      file.name,
      file.type,
    ),
    { status: 201 },
  );
});
