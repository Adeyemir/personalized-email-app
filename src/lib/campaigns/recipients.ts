import { z } from "zod";

export const MAX_SELECTED_CONTACTS = 10_000;
export const recipientSelection = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }).strict(),
  z
    .object({
      mode: z.literal("selected"),
      contactIds: z
        .array(z.uuid().transform((id) => id.toLowerCase()))
        .min(1, "Choose at least one contact.")
        .max(MAX_SELECTED_CONTACTS)
        .refine(
          (ids) => new Set(ids).size === ids.length,
          "Each contact can only be selected once.",
        ),
    })
    .strict(),
]);
export type RecipientSelection = z.infer<typeof recipientSelection>;
