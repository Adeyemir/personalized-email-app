import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerRoute } from "@/lib/auth/server";
import { getImage, removeImage } from "@/lib/email/assets";
const id = (request: Request) =>
  z.uuid().parse(new URL(request.url).pathname.split("/")[3]);
export const GET = ownerRoute(async (request) => {
  const image = await getImage(id(request));
  return new Response(new Uint8Array(image.content), {
    headers: {
      "Content-Type": image.mime_type,
      "Content-Disposition": `inline; filename="image-${image.id}.${image.mime_type === "image/png" ? "png" : "jpg"}"`,
      "X-Content-Type-Options": "nosniff",
      "X-Image-Width": String(image.width),
      "X-Image-Height": String(image.height),
    },
  });
});
export const DELETE = ownerRoute(async (request) =>
  NextResponse.json(await removeImage(id(request))),
);
