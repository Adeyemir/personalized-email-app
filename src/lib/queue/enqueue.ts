import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { transaction } from "@/db/transaction";
import { getEnv } from "@/lib/env";
import { eligibleSql } from "@/lib/contacts/service";
import { getPool } from "@/db/client";
import { recipientSelection } from "@/lib/campaigns/recipients";
import { constantTimeEqual } from "@/lib/security/secrets";
import { budget } from "./claim";
import { getCampaign } from "@/lib/campaigns/service";
import { HttpError } from "@/lib/http";
import { validateImages } from "@/lib/email/assets";
import { emailDesign } from "@/lib/email/design";
export const confirmationInput = z
  .object({
    count: z.number().int().positive(),
    version: z.number().int().positive(),
    confirmed: z.literal(true),
    confirmation: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
function confirmRecipients(id: string, version: number, ids: string[]) {
  return createHmac("sha256", getEnv().SESSION_SECRET)
    .update(JSON.stringify({ id, version, ids: [...ids].sort() }))
    .digest("hex");
}
export async function sendSummary(id: string) {
  const c = await getCampaign(id);
  if (c.status !== "draft")
    throw new HttpError(409, "Campaign already queued.");
  const selection = recipientSelection.parse(c.recipient_selection);
  const recipients = await getPool().query<{ id: string }>(
    `SELECT id FROM contacts WHERE ${eligibleSql} AND ($1::uuid[] IS NULL OR id=ANY($1::uuid[])) ORDER BY id`,
    [selection.mode === "selected" ? selection.contactIds : null],
  );
  return {
    count: recipients.rows.length,
    mode: selection.mode,
    unavailable:
      selection.mode === "selected"
        ? selection.contactIds.length - recipients.rows.length
        : 0,
    confirmation: confirmRecipients(
      id,
      c.version,
      recipients.rows.map((r) => r.id),
    ),
    version: c.version,
    ...(await budget()),
  };
}
export async function enqueue(id: string, input: unknown) {
  const data = confirmationInput.parse(input);
  return transaction(async (c) => {
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    const campaign = await c.query(
      "SELECT * FROM campaigns WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (
      !campaign.rowCount ||
      campaign.rows[0].status !== "draft" ||
      campaign.rows[0].version !== data.version
    )
      throw new HttpError(
        409,
        "Draft changed or already queued. Reload confirmation.",
      );
    const selection = recipientSelection.parse(
      campaign.rows[0].recipient_selection,
    );
    await validateImages(
      c,
      campaign.rows[0].body,
      emailDesign.parse(campaign.rows[0].email_design),
    );
    const recipients = await c.query<{
      id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
    }>(
      `SELECT id,email,first_name,last_name FROM contacts WHERE ${eligibleSql} AND ($1::uuid[] IS NULL OR id=ANY($1::uuid[])) ORDER BY id FOR SHARE`,
      [selection.mode === "selected" ? selection.contactIds : null],
    );
    if (recipients.rowCount !== data.count)
      throw new HttpError(
        409,
        "Eligible recipients changed. Review confirmation again.",
      );
    if (
      (selection.mode === "selected" && !data.confirmation) ||
      (data.confirmation &&
        !constantTimeEqual(
          data.confirmation,
          confirmRecipients(
            id,
            data.version,
            recipients.rows.map((r) => r.id),
          ),
        ))
    )
      throw new HttpError(
        409,
        "Recipients changed. Review confirmation again.",
      );
    const rows = recipients.rows.map((r) => ({
      ...r,
      token: randomBytes(32).toString("base64url"),
    }));
    await c.query(
      `INSERT INTO messages(campaign_id,contact_id,recipient_email,recipient_first_name,recipient_last_name,unsubscribe_token) SELECT $1,id,email,first_name,last_name,token FROM jsonb_to_recordset($2::jsonb) AS x(id uuid,email text,first_name text,last_name text,token text) ON CONFLICT(campaign_id,contact_id) DO NOTHING`,
      [id, JSON.stringify(rows)],
    );
    const e = getEnv();
    const snapshot = {
      name: e.SENDER_NAME,
      email: e.SENDER_EMAIL,
      replyTo: e.REPLY_TO_EMAIL,
      postalAddress: e.POSTAL_ADDRESS,
      appUrl: e.APP_URL,
      appName: e.APP_NAME,
    };
    await c.query(
      "UPDATE campaigns SET status='queued',sender_snapshot=$2,updated_at=now() WHERE id=$1",
      [id, JSON.stringify(snapshot)],
    );
    return { queued: rows.length };
  });
}
export async function changePause(id: string, pause: boolean) {
  return transaction(async (c) => {
    const r = await c.query(
      "UPDATE campaigns SET status=$2,updated_at=now() WHERE id=$1 AND status=ANY($3::campaign_status[]) RETURNING id",
      [
        id,
        pause ? "paused" : "queued",
        pause ? ["queued", "sending"] : ["paused"],
      ],
    );
    if (!r.rowCount)
      throw new HttpError(409, "Campaign cannot change to that state.");
    return { ok: true };
  });
}
