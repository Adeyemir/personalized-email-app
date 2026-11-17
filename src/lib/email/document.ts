import { z } from "zod";

export function safeEmailLink(value: string) {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !/[\x00-\x20\x7f]/.test(value) &&
      !value.includes("{{")
    );
  } catch {
    return false;
  }
}
const linkAttributes = z
  .object({
    href: z
      .string()
      .max(2000)
      .refine(
        safeEmailLink,
        "Use a full HTTP or HTTPS link without credentials.",
      ),
  })
  .strip();
const mark = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }).strict(),
  z.object({ type: z.literal("italic") }).strict(),
  z.object({ type: z.literal("link"), attrs: linkAttributes }).strict(),
]);
const text = z
  .object({
    type: z.literal("text"),
    text: z
      .string()
      .min(1)
      .max(100000)
      .refine((s) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)),
    marks: z
      .array(mark)
      .max(3)
      .refine(
        (marks) =>
          new Set(marks.map((item) => item.type)).size === marks.length,
      )
      .optional(),
  })
  .strict();
const paragraph = z
  .object({
    type: z.literal("paragraph"),
    content: z
      .array(
        z.discriminatedUnion("type", [
          text,
          z
            .object({
              type: z.literal("hardBreak"),
              marks: z.array(mark).max(3).optional(),
            })
            .strict(),
        ]),
      )
      .max(5000)
      .default([]),
  })
  .strict();
export const emailDocument = z
  .object({
    type: z.literal("doc"),
    content: z.array(paragraph).min(1).max(2000),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const nodes = doc.content.reduce(
      (count, block) => count + 1 + block.content.length,
      1,
    );
    if (nodes > 5000 || JSON.stringify(doc).length > 500000)
      ctx.addIssue({
        code: "custom",
        message:
          "This message has too much formatting. Simplify it before saving.",
      });
    if (documentText(doc).length > 100000)
      ctx.addIssue({
        code: "custom",
        message: "The message is limited to 100,000 characters.",
      });
  });
export type EmailDocument = z.infer<typeof emailDocument>;
export function documentText(
  doc: { content: z.infer<typeof paragraph>[] },
  includeLinks = false,
): string {
  return doc.content
    .map((block) =>
      block.content
        .map((node) => {
          if (node.type === "hardBreak") return "\n";
          const link = node.marks?.find((item) => item.type === "link");
          return (
            node.text +
            (includeLinks && link?.type === "link"
              ? ` (${link.attrs.href})`
              : "")
          );
        })
        .join(""),
    )
    .join("\n\n");
}

// Convert the previously supported formatting without parsing or trusting HTML.
export function legacyDocument(body: string): EmailDocument {
  return {
    type: "doc",
    content: body
      .replace(/\r\n?/g, "\n")
      .split(/\n{2,}/)
      .map((block) => {
        const content: z.infer<typeof paragraph>["content"] = [];
        const lines = block.split("\n");
        lines.forEach((line, at) => {
          if (at) content.push({ type: "hardBreak" });
          const pattern =
            /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
          let last = 0;
          for (const match of line.matchAll(pattern)) {
            if (match.index! > last)
              content.push({
                type: "text",
                text: line.slice(last, match.index),
              });
            if (match[1])
              content.push({
                type: "text",
                text: match[1],
                marks: [{ type: "bold" }],
              });
            else if (match[2])
              content.push({
                type: "text",
                text: match[2],
                marks: [{ type: "italic" }],
              });
            else if (safeEmailLink(match[4]))
              content.push({
                type: "text",
                text: match[3],
                marks: [{ type: "link", attrs: { href: match[4] } }],
              });
            else content.push({ type: "text", text: match[0] });
            last = match.index! + match[0].length;
          }
          if (last < line.length)
            content.push({ type: "text", text: line.slice(last) });
        });
        return { type: "paragraph", content };
      }),
  };
}
