import { z } from "zod";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_ASSET_BYTES = 1024 * 1024;
export const MAX_EMAIL_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_BODY_IMAGES = 3;
export const emailDesign = z
  .object({
    layout: z.enum(["plain", "branded"]).default("plain"),
    images: z
      .array(
        z
          .object({
            assetId: z.uuid().toLowerCase(),
            alt: z
              .string()
              .trim()
              .min(1)
              .max(180)
              .refine((s) => !/[\x00-\x1f\x7f]/.test(s)),
          })
          .strict(),
      )
      .max(MAX_BODY_IMAGES)
      .optional(),
    accentColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default("#18181b"),
    logoAssetId: z.uuid().toLowerCase().nullable().default(null),
    heading: z
      .string()
      .trim()
      .max(150)
      .refine((s) => !/[\x00-\x1f\x7f]/.test(s))
      .default(""),
    buttonLabel: z
      .string()
      .trim()
      .max(60)
      .refine((s) => !/[\x00-\x1f\x7f]/.test(s))
      .default(""),
    buttonUrl: z
      .union([
        z.literal(""),
        z
          .url()
          .max(2000)
          .refine((s) => {
            const url = new URL(s);
            return (
              url.protocol === "https:" &&
              !url.username &&
              !url.password &&
              !/[\r\n\0]/.test(s) &&
              !s.includes("{{")
            );
          }, "Use an HTTPS link without credentials or placeholders."),
      ])
      .default(""),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!!value.buttonLabel !== !!value.buttonUrl)
      ctx.addIssue({
        code: "custom",
        path: ["buttonUrl"],
        message: "Add both a button label and an HTTPS link.",
      });
  });
export type EmailDesign = z.infer<typeof emailDesign>;
export const plainDesign: EmailDesign = emailDesign.parse({});
export const templateInput = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((s) => !/[\x00-\x1f\x7f]/.test(s)),
    design: emailDesign,
  })
  .strict();

export const imageBlock = /^!\[([^\]\r\n]{1,180})\]\(asset:([a-f0-9-]{36})\)$/i;
export function bodyImages(body: string) {
  return [
    ...body.matchAll(/^!\[([^\]\r\n]{1,180})\]\(asset:([a-f0-9-]{36})\)$/gim),
  ].map((match) => ({ id: match[2].toLowerCase(), alt: match[1] }));
}
export function referencedImages(body: string, design: EmailDesign) {
  return [
    ...new Set([
      ...bodyImages(body).map((image) => image.id),
      ...(design.images ?? []).map((image) => image.assetId),
      ...(design.layout === "branded" && design.logoAssetId
        ? [design.logoAssetId]
        : []),
    ]),
  ];
}
export type RenderImage = { src: string; width: number; height: number };
