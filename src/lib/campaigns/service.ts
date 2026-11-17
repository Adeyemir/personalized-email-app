import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getPool } from "@/db/client";
import { transaction } from "@/db/transaction";
import { campaignInput, draftUpdate } from "./validation";
import { paging } from "@/lib/validation/common";
import { HttpError } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { emailContent } from "@/lib/email/content";
import { validateImages } from "@/lib/email/assets";
import { emailDesign, type EmailDesign } from "@/lib/email/design";
import { sendEmail, type Sender } from "@/lib/email/resend";
import { consumeLimits } from "@/lib/auth/rate-limit";
import type { RecipientSelection } from "./recipients";
import type { EmailDocument } from "@/lib/email/document";
export type Campaign = {
  id: string;
  name: string;
  subject: string;
  body: string;
  body_document: EmailDocument | null;
  email_design: EmailDesign;
  recipient_selection: RecipientSelection;
  status: string;
  version: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  last_error: string | null;
  sender_snapshot: {
    name: string;
    email: string;
    replyTo: string;
    postalAddress: string;
    appUrl: string;
    appName: string;
  } | null;
};
export async function createDraft(input: unknown) {
  const data = campaignInput.parse(input);
  return transaction(async (client) => {
    await validateImages(client, data.body, data.design);
    return (
      await client.query<{ id: string }>(
        "INSERT INTO campaigns(name,subject,body,recipient_selection,email_design,body_document) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
        [
          data.name,
          data.subject,
          data.body,
          JSON.stringify(data.recipientSelection),
          JSON.stringify(data.design),
          data.document ? JSON.stringify(data.document) : null,
        ],
      )
    ).rows[0];
  });
}
export async function getCampaign(id: string) {
  const r = await getPool().query<Campaign>(
    "SELECT * FROM campaigns WHERE id=$1",
    [id],
  );
  if (!r.rowCount) throw new HttpError(404, "Campaign not found.");
  return r.rows[0];
}
export async function updateDraft(id: string, input: unknown) {
  const d = draftUpdate.parse(input);
  return transaction(async (client) => {
    const existing = (
      await client.query<Campaign>(
        "SELECT * FROM campaigns WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
    if (
      !existing ||
      existing.status !== "draft" ||
      existing.version !== d.version
    )
      throw new HttpError(
        409,
        "This draft changed or is already queued. Reload before editing.",
      );
    await validateImages(
      client,
      d.body,
      d.design ?? emailDesign.parse(existing.email_design),
    );
    const r = await client.query(
      "UPDATE campaigns SET name=$2,subject=$3,body=$4,recipient_selection=coalesce($6::jsonb,recipient_selection),email_design=coalesce($7::jsonb,email_design),body_document=$8::jsonb,version=version+1,updated_at=now() WHERE id=$1 AND status='draft' AND version=$5 RETURNING version",
      [
        id,
        d.name,
        d.subject,
        d.body,
        d.version,
        JSON.stringify(d.recipientSelection),
        JSON.stringify(d.design),
        d.document
          ? JSON.stringify(d.document)
          : d.document === undefined &&
              d.body === existing.body &&
              existing.body_document
            ? JSON.stringify(existing.body_document)
            : null,
      ],
    );
    if (!r.rowCount)
      throw new HttpError(
        409,
        "This draft changed or is already queued. Reload before editing.",
      );
    return r.rows[0] as { version: number };
  });
}
export async function deleteDraft(id: string) {
  const r = await getPool().query(
    "DELETE FROM campaigns WHERE id=$1 AND status='draft' RETURNING id",
    [id],
  );
  if (!r.rowCount) throw new HttpError(409, "Only drafts can be deleted.");
  return { ok: true };
}
export async function listCampaigns(input: unknown) {
  const p = paging.parse(input);
  const status = z.enum(["all", "draft", "sent"]).parse(p.status);
  const r = await getPool().query<Campaign & { total_count: number }>(
    `SELECT campaigns.*,count(*) OVER()::int AS total_count,(SELECT count(*)::int FROM messages m WHERE m.campaign_id=campaigns.id) AS recipients,(SELECT count(*)::int FROM messages m WHERE m.campaign_id=campaigns.id AND m.status='delivered') AS delivered FROM campaigns WHERE ($1='all' OR ($1='draft' AND status='draft') OR ($1='sent' AND status<>'draft')) ORDER BY created_at DESC,id LIMIT 25 OFFSET $2`,
    [status, (p.page - 1) * 25],
  );
  return { rows: r.rows, total: r.rows[0]?.total_count ?? 0, page: p.page };
}
export async function sendTest(id: string, sender: Sender = sendEmail) {
  const limit = await consumeLimits(
    [{ key: "test-email:owner", limit: 5 }],
    3600,
  );
  if (!limit.allowed)
    throw new HttpError(429, "Test limit reached (5 per hour).");
  const c = await getCampaign(id);
  if (c.status !== "draft")
    throw new HttpError(409, "Tests are sent from drafts only.");
  const env = getEnv();
  const rendered = await emailContent(
    c,
    "Alex",
    env.POSTAL_ADDRESS,
    env.APP_NAME,
  );
  await sender(
    {
      from: `"${env.SENDER_NAME.replace(/["\\]/g, "\\$&")}" <${env.SENDER_EMAIL}>`,
      to: [env.ADMIN_EMAIL],
      replyTo: env.REPLY_TO_EMAIL,
      ...rendered,
      subject: `[Test] ${rendered.subject}`,
      tags: [{ name: "irgbs_test", value: "true" }],
    },
    `test-${randomUUID()}`,
  );
  return { ok: true };
}
