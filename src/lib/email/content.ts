import "server-only";
import type { PoolClient } from "pg";
import { getPool } from "@/db/client";
import type { Campaign } from "@/lib/campaigns/service";
import { emailDesign, referencedImages, type RenderImage } from "./design";
import { renderEmail } from "./render";
import type { StoredAsset } from "./assets";

export async function emailContent(
  campaign: Campaign,
  first: string | null,
  postal: string,
  brandName: string,
  unsubscribeUrl?: string,
  client?: PoolClient,
) {
  const design = emailDesign.parse(campaign.email_design);
  const ids = referencedImages(campaign.body, design);
  const assets = ids.length
    ? (
        await (client ?? getPool()).query<StoredAsset>(
          "SELECT id,filename,mime_type,bytes,width,height,content FROM email_assets WHERE id=ANY($1::uuid[]) ORDER BY id",
          [ids],
        )
      ).rows
    : [];
  if (assets.length !== ids.length) throw new Error("Campaign image missing");
  const images: Record<string, RenderImage> = Object.fromEntries(
    assets.map((asset) => [
      asset.id,
      {
        src: "cid:asset-" + asset.id,
        width: asset.width,
        height: asset.height,
      },
    ]),
  );
  return {
    ...renderEmail(
      { ...campaign, design, document: campaign.body_document },
      first,
      postal,
      unsubscribeUrl,
      {
        brandName,
        images,
      },
    ),
    ...(assets.length
      ? {
          attachments: assets.map((asset) => ({
            content: asset.content.toString("base64"),
            filename: asset.filename,
            contentType: asset.mime_type,
            contentId: "asset-" + asset.id,
          })),
        }
      : {}),
  };
}
