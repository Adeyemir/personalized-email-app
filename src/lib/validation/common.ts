import { z } from "zod";
export const normalizedEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));
export const nameField = z
  .string()
  .trim()
  .max(100)
  .refine(
    (v) => !/[\x00-\x1f\x7f]/.test(v),
    "Names cannot contain control characters",
  );
export const contactInput = z
  .object({
    email: normalizedEmail,
    first_name: nameField.default(""),
    last_name: nameField.default(""),
    consent: z.literal(true),
  })
  .strict();
export const contactEdit = contactInput.omit({ consent: true });
export const paging = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  search: z.string().trim().max(200).default(""),
  status: z.string().max(30).default("all"),
});
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43,64}$/);
export function resourceId(request: Request) {
  return z.uuid().parse(new URL(request.url).pathname.split("/")[3]);
}
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");
