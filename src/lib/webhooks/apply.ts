import "server-only";
import type { PoolClient } from "pg";
import { transaction } from "@/db/transaction";
import { getPool } from "@/db/client";
import { eventSchema, nextStatus, type EmailEvent } from "./verify";
async function applyOne(c: PoolClient, id: string) {
  const inbox = (
    await c.query(
      "SELECT * FROM webhook_events WHERE provider_event_id=$1 FOR UPDATE",
      [id],
    )
  ).rows[0];
  if (!inbox || inbox.processed_at) return;
  const e = eventSchema.parse(inbox.payload);
  if (e.data.tags?.irgbs_test === "true") {
    await c.query(
      "UPDATE webhook_events SET processed_at=now() WHERE provider_event_id=$1",
      [id],
    );
    return;
  }
  const lookup = (
    await c.query(
      "SELECT id,campaign_id,contact_id FROM messages WHERE provider_message_id=$1",
      [e.data.email_id],
    )
  ).rows[0];
  if (!lookup) return;
  await c.query("SELECT id FROM campaigns WHERE id=$1 FOR UPDATE", [
    lookup.campaign_id,
  ]);
  await c.query("SELECT id FROM contacts WHERE id=$1 FOR UPDATE", [
    lookup.contact_id,
  ]);
  const m = (
    await c.query("SELECT * FROM messages WHERE id=$1 FOR UPDATE", [lookup.id])
  ).rows[0];
  const status = nextStatus(m.status, e.type);
  const at = e.created_at;
  const reason =
    (
      e.data.bounce?.message ??
      e.data.failed?.reason ??
      e.data.suppressed?.message ??
      null
    )?.slice(0, 4000) ?? null;
  await c.query(
    `UPDATE messages SET status=$2::message_status,sent_at=CASE WHEN $3 IN ('email.sent','email.delivered','email.delivery_delayed','email.bounced','email.complained') THEN coalesce(sent_at,$4::timestamptz) ELSE sent_at END,delivered_at=CASE WHEN $3='email.delivered' THEN coalesce(delivered_at,$4::timestamptz) ELSE delivered_at END,bounced_at=CASE WHEN $3='email.bounced' THEN coalesce(bounced_at,$4::timestamptz) ELSE bounced_at END,complained_at=CASE WHEN $3='email.complained' THEN coalesce(complained_at,$4::timestamptz) ELSE complained_at END,failed_at=CASE WHEN $3='email.failed' THEN coalesce(failed_at,$4::timestamptz) ELSE failed_at END,delayed_at=CASE WHEN $3='email.delivery_delayed' THEN coalesce(delayed_at,$4::timestamptz) ELSE delayed_at END,error=CASE WHEN $5::text IS NOT NULL AND $2::text IN ('bounced','failed','suppressed') THEN $5 ELSE error END,last_provider_event_at=greatest(last_provider_event_at,$4::timestamptz),updated_at=now() WHERE id=$1`,
    [m.id, status, e.type, at, reason],
  );
  const hardBounce =
    e.type === "email.bounced" &&
    e.data.bounce?.type?.toLowerCase() !== "temporary";
  if (
    e.type === "email.complained" ||
    hardBounce ||
    e.type === "email.suppressed"
  ) {
    const target =
      e.type === "email.complained"
        ? "complained"
        : hardBounce
          ? "bounced"
          : "suppressed";
    await c.query(
      `UPDATE contacts SET status=CASE WHEN status='complained' OR $2='complained' THEN 'complained'::contact_status WHEN unsubscribed_at IS NOT NULL THEN 'unsubscribed'::contact_status WHEN bounced_at IS NOT NULL OR $2='bounced' THEN 'bounced'::contact_status ELSE 'suppressed'::contact_status END,complained_at=CASE WHEN $2='complained' THEN coalesce(complained_at,$3::timestamptz) ELSE complained_at END,bounced_at=CASE WHEN $2='bounced' THEN coalesce(bounced_at,$3::timestamptz) ELSE bounced_at END,suppressed_at=CASE WHEN $2='suppressed' THEN coalesce(suppressed_at,$3::timestamptz) ELSE suppressed_at END,suppression_reason=coalesce($4,suppression_reason),updated_at=now() WHERE id=$1`,
      [m.contact_id, target, at, reason],
    );
  }
  await c.query(
    "UPDATE webhook_events SET processed_at=now(),processing_error=NULL WHERE provider_event_id=$1",
    [id],
  );
}
export async function ingestEvent(id: string, event: EmailEvent) {
  return transaction(async (c) => {
    await c.query(
      "INSERT INTO webhook_events(provider_event_id,type,provider_message_id,event_created_at,payload) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(provider_event_id) DO NOTHING",
      [
        id,
        event.type,
        event.data.email_id,
        event.created_at,
        JSON.stringify(event),
      ],
    );
    await applyOne(c, id);
    return { ok: true };
  });
}
export async function replayPending() {
  const rows = await getPool().query<{ provider_event_id: string }>(
    "SELECT provider_event_id FROM webhook_events WHERE processed_at IS NULL AND (EXISTS(SELECT 1 FROM messages WHERE provider_message_id=webhook_events.provider_message_id) OR payload->'data'->'tags'->>'irgbs_test'='true') ORDER BY received_at LIMIT 100",
  );
  for (const row of rows.rows)
    await transaction((c) => applyOne(c, row.provider_event_id));
}
