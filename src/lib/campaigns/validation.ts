import { z } from "zod";
import { recipientSelection } from "./recipients";
import {
  emailDocument,
  documentText,
  type EmailDocument,
} from "@/lib/email/document";
import {
  emailDesign,
  plainDesign,
  bodyImages,
  MAX_BODY_IMAGES,
} from "@/lib/email/design";
const placeholders = (s: string) => !/{{(?!first_name}})[^}]*}}/.test(s);
const campaignFields = z
  .object({
    document: emailDocument.nullable().optional(),
    recipientSelection: recipientSelection.default({ mode: "all" }),
    design: emailDesign.default(plainDesign),
    name: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .refine((s) => !s.includes("\0"), "Name cannot contain null characters"),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((s) => !/[\r\n\0]/.test(s), "Subject cannot contain newlines")
      .refine(placeholders, "Only {{first_name}} is supported"),
    body: z
      .string()
      .min(1)
      .max(100000)
      .refine((s) => !s.includes("\0"), "Body cannot contain null characters")
      .refine(
        (s) => bodyImages(s).length <= MAX_BODY_IMAGES,
        "Use at most three images in an email.",
      )
      .refine(placeholders, "Only {{first_name}} is supported"),
  })
  .strict();
function matchesDocument(
  value: { body: string; document?: EmailDocument | null },
  ctx: z.RefinementCtx,
) {
  if (value.document && value.body !== documentText(value.document))
    ctx.addIssue({
      code: "custom",
      path: ["body"],
      message:
        "Message text and formatting do not match. Reload the draft and try again.",
    });
}
export const campaignInput = campaignFields.superRefine(matchesDocument);
export const draftUpdate = campaignFields
  .extend({
    recipientSelection: recipientSelection.optional(),
    design: emailDesign.optional(),
    version: z.number().int().positive(),
  })
  .superRefine(matchesDocument);
