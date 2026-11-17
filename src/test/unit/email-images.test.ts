import { expect, it } from "vitest";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { normalizeImage } from "@/lib/email/assets";
import { renderEmail } from "@/lib/email/render";
import {
  emailDesign,
  plainDesign,
  referencedImages,
  MAX_UPLOAD_BYTES,
} from "@/lib/email/design";
import { campaignInput } from "@/lib/campaigns/validation";

it("checks actual image bytes, bounds uploads, and rejects active or corrupt files", async () => {
  for (const [bytes, type] of [
    [
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
      "image/png",
    ],
    [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]), "image/png"],
    [Buffer.from("plain text"), "image/jpeg"],
    [Buffer.alloc(MAX_UPLOAD_BYTES + 1), "image/png"],
  ] as const)
    await expect(normalizeImage(bytes, "test.png", type)).rejects.toMatchObject(
      { status: 400 },
    );
});
it("normalizes real images, strips metadata, resizes, and sanitizes names", async () => {
  const bytes = await sharp({
    create: {
      width: 2000,
      height: 1000,
      channels: 4,
      background: { r: 50, g: 100, b: 150, alpha: 0.5 },
    },
  })
    .png()
    .withMetadata()
    .toBuffer();
  const result = await normalizeImage(
    bytes,
    "../../brand logo.png",
    "image/png",
  );
  expect(result).toMatchObject({
    filename: "brand logo.png",
    mime_type: "image/png",
    width: 1600,
    height: 800,
  });
  expect((await sharp(result.content).metadata()).exif).toBeUndefined();
  await expect(
    normalizeImage(bytes, "image.jpg", "image/jpeg"),
  ).rejects.toMatchObject({ status: 400 });
});
it("renders only uploaded image references and escapes descriptions, headings, and branding", () => {
  const id = randomUUID();
  const design = emailDesign.parse({
    layout: "branded",
    heading: '<img src=x onerror="alert(1)">',
    buttonLabel: 'Read "more"',
    buttonUrl: 'https://example.test/?x="y"',
    logoAssetId: id,
  });
  const result = renderEmail(
    {
      subject: "Test",
      body: `Hello {{first_name}}\n\n![A \"photo\"](asset:${id})\n\n<script>alert(1)</script>`,
      design,
    },
    "<name>",
    "<address>",
    "https://example.test/unsubscribe/token",
    {
      brandName: '<Brand "Name">',
      images: { [id]: { src: "cid:asset-" + id, width: 300, height: 150 } },
    },
  );
  expect(result.html).toContain('src="cid:asset-' + id + '"');
  expect(result.html).toContain('alt="A &quot;photo&quot;"');
  expect(result.html).not.toContain("<script>");
  expect(result.html).not.toContain("<img src=x");
  expect(result.html).toContain("&lt;name&gt;");
  expect(result.html).toContain("x=&quot;y&quot;");
  expect(result.text).toContain('[Image: A "photo"]');
  expect(result.text).toContain('Read "more": https://example.test/');
  expect(
    referencedImages(`![One](asset:${id})\n\n![Two](asset:${id})`, design),
  ).toEqual([id]);
});
it("blocks unsafe buttons and image sources, bounds media count, and keeps plain emails supported", () => {
  expect(
    emailDesign.safeParse({
      buttonLabel: "Go",
      buttonUrl: "javascript:alert(1)",
    }).success,
  ).toBe(false);
  expect(
    emailDesign.safeParse({
      buttonLabel: "Go",
      buttonUrl: "https://user:pass@example.test",
    }).success,
  ).toBe(false);
  expect(emailDesign.safeParse({ buttonLabel: "Go" }).success).toBe(false);
  expect(
    emailDesign.safeParse({ accentColor: "red; background:url(x)" }).success,
  ).toBe(false);
  const id = randomUUID();
  const body = `![Photo](asset:${id})`;
  expect(
    campaignInput.safeParse({
      name: "n",
      subject: "s",
      body: Array(4).fill(body).join("\n\n"),
    }).success,
  ).toBe(false);
  const result = renderEmail(
    { subject: "s", body, design: plainDesign },
    null,
    "Address",
    undefined,
    {
      images: {
        [id]: { src: "https://evil.test/image.png", width: 100, height: 100 },
      },
    },
  );
  expect(result.html).not.toContain("<img");
  expect(result.html).toContain("[Image: Photo]");
});
