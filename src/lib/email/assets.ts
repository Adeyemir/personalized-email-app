import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { getPool } from "@/db/client";
import { transaction } from "@/db/transaction";
import { HttpError } from "@/lib/http";
import {
  emailDesign,
  MAX_UPLOAD_BYTES,
  MAX_ASSET_BYTES,
  MAX_EMAIL_IMAGE_BYTES,
  referencedImages,
  bodyImages,
  MAX_BODY_IMAGES,
  templateInput,
  type EmailDesign,
} from "./design";

export type Asset = {
  id: string;
  filename: string;
  mime_type: "image/jpeg" | "image/png";
  bytes: number;
  width: number;
  height: number;
};
export type StoredAsset = Asset & { content: Buffer };
export async function normalizeImage(
  bytes: Uint8Array,
  filename: string,
  mime: string,
) {
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES)
    throw new HttpError(
      400,
      "Choose a PNG or JPEG image no larger than 2 MiB.",
    );
  const type = z.enum(["image/jpeg", "image/png"]).safeParse(mime);
  const content = Buffer.from(bytes);
  const png = content
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = content[0] === 255 && content[1] === 216 && content[2] === 255;
  if (!type.success || (type.data === "image/png" ? !png : !jpeg))
    throw new HttpError(
      400,
      "Upload a genuine PNG or JPEG image. SVG and other files are not supported.",
    );
  try {
    const image = sharp(content, {
      limitInputPixels: 16_000_000,
      failOn: "warning",
    });
    const metadata = await image.metadata();
    if (
      !["png", "jpeg"].includes(metadata.format ?? "") ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error("Unsupported image");
    const pipeline = image.rotate().resize({
      width: 1600,
      height: 1600,
      fit: "inside",
      withoutEnlargement: true,
    });
    const result = await (
      metadata.hasAlpha
        ? pipeline.png({ compressionLevel: 9 })
        : pipeline.jpeg({ quality: 85 })
    ).toBuffer({ resolveWithObject: true });
    if (result.data.length > MAX_ASSET_BYTES)
      throw new HttpError(
        400,
        "This image is still too large after optimization. Choose a smaller image.",
      );
    const name = z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine((s) => !/[\x00-\x1f\x7f]/.test(s))
      .parse(filename);
    const stem =
      (name.split(/[\\/]/).pop() ?? "image")
        .replace(/\.[^.]+$/, "")
        .replace(/[^a-zA-Z0-9 _-]/g, "")
        .trim()
        .slice(0, 100) || "image";
    return {
      content: result.data,
      filename: stem + (metadata.hasAlpha ? ".png" : ".jpg"),
      mime_type: metadata.hasAlpha
        ? ("image/png" as const)
        : ("image/jpeg" as const),
      bytes: result.data.length,
      width: result.info.width,
      height: result.info.height,
    };
  } catch (error) {
    if (error instanceof HttpError || error instanceof z.ZodError) throw error;
    throw new HttpError(
      400,
      "This image could not be read. Choose a valid PNG or JPEG up to 16 megapixels.",
    );
  }
}
export async function uploadImage(
  bytes: Uint8Array,
  filename: string,
  mime: string,
) {
  const image = await normalizeImage(bytes, filename, mime);
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(87001)");
    const usage = (
      await client.query(
        "SELECT count(*)::int AS count,coalesce(sum(bytes),0)::int AS bytes FROM email_assets",
      )
    ).rows[0];
    if (usage.count >= 100 || usage.bytes + image.bytes > 64 * 1024 * 1024)
      throw new HttpError(
        409,
        "Your image library is full. Remove unused images first.",
      );
    return (
      await client.query<Asset>(
        "INSERT INTO email_assets(id,filename,mime_type,content,bytes,width,height) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,filename,mime_type,bytes,width,height",
        [
          randomUUID(),
          image.filename,
          image.mime_type,
          image.content,
          image.bytes,
          image.width,
          image.height,
        ],
      )
    ).rows[0];
  });
}
export async function listImages() {
  return (
    await getPool().query<Asset>(
      "SELECT id,filename,mime_type,bytes,width,height FROM email_assets ORDER BY created_at DESC,id LIMIT 100",
    )
  ).rows;
}
export async function getImage(id: string) {
  const row = (
    await getPool().query<StoredAsset>(
      "SELECT id,filename,mime_type,bytes,width,height,content FROM email_assets WHERE id=$1",
      [z.uuid().parse(id)],
    )
  ).rows[0];
  if (!row) throw new HttpError(404, "Image not found.");
  return row;
}
export async function validateImages(
  client: PoolClient,
  body: string,
  design: EmailDesign,
) {
  if (bodyImages(body).length + (design.images?.length ?? 0) > MAX_BODY_IMAGES)
    throw new HttpError(
      400,
      "Use at most three images in an email, plus a logo.",
    );
  const ids = referencedImages(body, design).map((id) => z.uuid().parse(id));
  if (!ids.length) return;
  const rows = await client.query<{ id: string; bytes: number }>(
    "SELECT id,bytes FROM email_assets WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE",
    [ids],
  );
  if (rows.rows.length !== ids.length)
    throw new HttpError(
      400,
      "An image is missing. Choose it again before saving or sending.",
    );
  if (
    rows.rows.reduce((sum, row) => sum + row.bytes, 0) > MAX_EMAIL_IMAGE_BYTES
  )
    throw new HttpError(400, "Use images totaling at most 3 MiB per email.");
}
export async function removeImage(id: string) {
  id = z.uuid().parse(id);
  return transaction(async (client) => {
    const asset = await client.query(
      "SELECT id FROM email_assets WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!asset.rowCount) throw new HttpError(404, "Image not found.");
    const used = await client.query(
      "SELECT 1 FROM campaigns WHERE body ILIKE $2 OR email_design->>'logoAssetId'=$1 OR email_design->'images' @> jsonb_build_array(jsonb_build_object('assetId',$1::text)) UNION ALL SELECT 1 FROM email_templates WHERE design->>'logoAssetId'=$1 LIMIT 1",
      [id, `%asset:${id}%`],
    );
    if (used.rowCount)
      throw new HttpError(
        409,
        "This image is used by a campaign or template. Remove it there first; images in sent campaigns are kept.",
      );
    await client.query("DELETE FROM email_assets WHERE id=$1", [id]);
    return { ok: true };
  });
}
export async function listTemplates() {
  return (
    await getPool().query<{ id: string; name: string; design: EmailDesign }>(
      "SELECT id,name,design FROM email_templates ORDER BY created_at DESC,id LIMIT 20",
    )
  ).rows;
}
export async function saveTemplate(input: unknown) {
  const data = templateInput.parse(input);
  const design = { ...data.design, images: undefined };
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(87002)");
    await validateImages(client, "", design);
    const count = (
      await client.query("SELECT count(*)::int AS n FROM email_templates")
    ).rows[0].n;
    if (count >= 20)
      throw new HttpError(
        409,
        "Keep at most 20 templates. Remove an unused template first.",
      );
    try {
      return (
        await client.query(
          "INSERT INTO email_templates(name,design) VALUES($1,$2) RETURNING id,name,design",
          [data.name, JSON.stringify(design)],
        )
      ).rows[0] as { id: string; name: string; design: EmailDesign };
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new HttpError(
          409,
          "A template with that name already exists. Choose another name.",
        );
      throw error;
    }
  });
}
export async function removeTemplate(id: string) {
  const result = await getPool().query(
    "DELETE FROM email_templates WHERE id=$1 RETURNING id",
    [z.uuid().parse(id)],
  );
  if (!result.rowCount) throw new HttpError(404, "Template not found.");
  return { ok: true };
}
export { emailDesign };
