import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { databaseTests } from "../database";
import {
  uploadImage,
  removeImage,
  saveTemplate,
  listTemplates,
  removeTemplate,
} from "@/lib/email/assets";
import {
  createDraft,
  updateDraft,
  getCampaign,
  sendTest,
} from "@/lib/campaigns/service";
import { enqueue, sendSummary } from "@/lib/queue/enqueue";
import { processQueue } from "@/lib/queue/process";
import { addContact } from "@/lib/contacts/service";
import { emailDesign } from "@/lib/email/design";
import { emailContent } from "@/lib/email/content";
import { getPool } from "@/db/client";
import { sessionConfig } from "@/lib/auth/server";
import { signSession, cookieName } from "@/lib/auth/session";
import { testEnv } from "../fixtures/env";
import {
  GET as imagesRoute,
  POST as uploadRoute,
} from "@/app/api/email-assets/route";
import { GET as imageRoute } from "@/app/api/email-assets/[id]/route";
import {
  GET as templatesRoute,
  POST as templateRoute,
} from "@/app/api/email-templates/route";

databaseTests();
const content = {
  name: "Image test",
  subject: "Hello",
  body: "Hello {{first_name}}",
};
async function image() {
  const bytes = await sharp({
    create: { width: 80, height: 40, channels: 4, background: "#18181b" },
  })
    .png()
    .toBuffer();
  return { bytes, asset: await uploadImage(bytes, "logo.png", "image/png") };
}
it("keeps image uploads, private image reads, and templates behind authentication and origin checks", async () => {
  const path = testEnv.APP_URL + "/api/email-assets";
  expect((await imagesRoute(new NextRequest(path))).status).toBe(401);
  expect(
    (await imageRoute(new NextRequest(path + "/" + randomUUID()))).status,
  ).toBe(401);
  expect(
    (
      await templatesRoute(
        new NextRequest(testEnv.APP_URL + "/api/email-templates"),
      )
    ).status,
  ).toBe(401);
  const token = await signSession(sessionConfig());
  const auth = {
    Cookie: `${cookieName(false)}=${token}`,
    Origin: testEnv.APP_URL,
  };
  const bytes = await sharp({
    create: { width: 20, height: 10, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
  function form() {
    const data = new FormData();
    data.set(
      "file",
      new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }),
    );
    return data;
  }
  expect(
    (
      await uploadRoute(
        new NextRequest(path, {
          method: "POST",
          headers: { ...auth, Origin: "https://wrong.example" },
          body: form(),
        }),
      )
    ).status,
  ).toBe(403);
  const uploaded = await uploadRoute(
    new NextRequest(path, { method: "POST", headers: auth, body: form() }),
  );
  expect(uploaded.status).toBe(201);
  const asset = await uploaded.json();
  const response = await imageRoute(
    new NextRequest(path + "/" + asset.id, { headers: auth }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("private");
  expect(["image/png", "image/jpeg"]).toContain(
    response.headers.get("Content-Type"),
  );
  expect(
    (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width,
  ).toBe(20);
  const template = await templateRoute(
    new NextRequest(testEnv.APP_URL + "/api/email-templates", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "My brand",
        design: emailDesign.parse({ layout: "branded", logoAssetId: asset.id }),
      }),
    }),
  );
  expect(template.status).toBe(201);
});
it("persists design, validates references, protects used assets, and preserves old-client edits", async () => {
  const { asset } = await image();
  const design = emailDesign.parse({
    layout: "branded",
    logoAssetId: asset.id,
    heading: "An update",
    accentColor: "#123456",
  });
  const template = await saveTemplate({ name: "Updates", design });
  expect((await listTemplates())[0].design).toEqual(design);
  await expect(removeImage(asset.id)).rejects.toMatchObject({ status: 409 });
  const { id } = await createDraft({ ...content, design });
  await removeTemplate(template.id);
  await updateDraft(id, { ...content, version: 1 });
  expect((await getCampaign(id)).email_design).toEqual(design);
  await expect(removeImage(asset.id)).rejects.toMatchObject({ status: 409 });
  await expect(
    createDraft({ ...content, body: `![Missing](asset:${randomUUID()})` }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    createDraft({
      ...content,
      design: { ...design, logoAssetId: randomUUID() },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await updateDraft(id, {
    ...content,
    version: 2,
    design: emailDesign.parse({}),
  });
  expect(await removeImage(asset.id)).toEqual({ ok: true });
});
it("embeds the same CID image once for test sends and queued sends, without a public image URL", async () => {
  const { asset } = await image();
  const design = emailDesign.parse({
    layout: "branded",
    logoAssetId: asset.id,
    heading: "Our update",
    images: [{ assetId: asset.id, alt: "Our photo" }],
    buttonLabel: "Read more",
    buttonUrl: "https://example.test/update",
  });
  const { id } = await createDraft({
    ...content,
    body: "Hi {{first_name}}",
    design,
  });
  let tests = 0;
  await sendTest(id, async (payload) => {
    tests++;
    expect(payload.to).toEqual([testEnv.ADMIN_EMAIL]);
    expect(payload.attachments).toHaveLength(1);
    expect(payload.html).toContain("cid:asset-" + asset.id);
    expect(payload.html).not.toContain("/api/email-assets/");
    expect(payload.attachments?.[0].contentId).toBe("asset-" + asset.id);
    expect(
      Buffer.from(payload.attachments?.[0].content as string, "base64").length,
    ).toBe(asset.bytes);
    return randomUUID();
  });
  expect(tests).toBe(1);
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM messages")).rows[0]
      .n,
  ).toBe(0);
  await addContact({ email: "person@example.test", consent: true });
  const summary = await sendSummary(id);
  await enqueue(id, {
    ...{
      count: summary.count,
      version: summary.version,
      confirmation: summary.confirmation,
    },
    confirmed: true,
  });
  await expect(removeImage(asset.id)).rejects.toMatchObject({ status: 409 });
  let sends = 0;
  await processQueue(async (payload, key) => {
    sends++;
    expect(payload.attachments).toHaveLength(1);
    expect(payload.html).toContain("cid:asset-" + asset.id);
    expect(payload.html).toContain("Unsubscribe");
    expect(payload.html).toContain("Read more");
    return key;
  });
  expect(sends).toBe(1);
});

it("stores uploaded images separately from message text and excludes them from reusable templates", async () => {
  const { asset } = await image();
  const design = emailDesign.parse({
    images: [{ assetId: asset.id, alt: 'A photo with "quotes"' }],
  });
  const { id } = await createDraft({ ...content, design });
  const campaign = await getCampaign(id);
  expect(campaign.body).toBe(content.body);
  expect(campaign.email_design.images).toEqual(design.images);
  await expect(removeImage(asset.id)).rejects.toMatchObject({ status: 409 });
  const rendered = await emailContent(campaign, "Alex", "Address", "Brand");
  expect(rendered.html).toContain('alt="A photo with &quot;quotes&quot;"');
  expect(rendered.text).toContain('[Image: A photo with "quotes"]');
  const template = await saveTemplate({ name: "Reusable design", design });
  expect(template.design.images).toBeUndefined();
});
it("keeps campaign designs independent from deleted templates and does not fetch remote media", async () => {
  const template = await saveTemplate({
    name: "Plain update",
    design: emailDesign.parse({ layout: "branded", heading: "Heading" }),
  });
  const { id } = await createDraft({ ...content, design: template.design });
  await removeTemplate(template.id);
  const output = await emailContent(
    await getCampaign(id),
    "Alex",
    "Address",
    "Workspace",
  );
  expect(output.html).toContain("Heading");
  expect(output.html).toContain("Workspace");
  expect(output.attachments).toBeUndefined();
  await expect(
    saveTemplate({
      name: "Unsafe",
      design: {
        layout: "branded",
        buttonLabel: "Go",
        buttonUrl: "http://localhost/private",
      },
    }),
  ).rejects.toThrow();
});
