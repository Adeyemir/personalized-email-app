import "server-only";
import { getEnv } from "@/lib/env";
import { transaction } from "@/db/transaction";
import { getPool } from "@/db/client";
import type { PoolClient } from "pg";
export const QUEUE_LOCK = 80202;
export const utcStart =
  "date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
export async function budget(c: Pick<PoolClient, "query"> = getPool()) {
  const r = await c.query<{ sent: number; inflight: number }>(
    `SELECT count(*) FILTER (WHERE sent_at >= ${utcStart})::int AS sent, count(*) FILTER (WHERE status='sending' AND sent_at IS NULL)::int AS inflight FROM messages`,
  );
  const { sent, inflight } = r.rows[0];
  return {
    cap: getEnv().DAILY_SEND_CAP,
    sent,
    inflight,
    remaining: Math.max(0, getEnv().DAILY_SEND_CAP - sent - inflight),
  };
}
export type Claim = {
  id: string;
  campaign_id: string;
  contact_id: string;
  claimed_at: Date;
};
export async function claimBatch(): Promise<Claim[]> {
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock($1)", [QUEUE_LOCK]);
    await c.query(
      "UPDATE messages SET status=CASE WHEN attempt_count>=4 THEN 'failed'::message_status ELSE 'queued'::message_status END,error=CASE WHEN attempt_count>=4 THEN 'Send attempts exhausted after lease expiry.' ELSE error END,failed_at=CASE WHEN attempt_count>=4 THEN now() ELSE failed_at END,claimed_at=NULL,lease_expires_at=NULL,updated_at=now() WHERE status='sending' AND lease_expires_at < clock_timestamp()",
    );
    const remaining = (await budget(c)).remaining;
    if (!remaining) return [];
    const r = await c.query<Claim>(
      `WITH candidates AS (SELECT m.id FROM messages m JOIN campaigns c ON c.id=m.campaign_id WHERE m.status='queued' AND m.attempt_count<4 AND m.next_attempt_at<=clock_timestamp() AND c.status IN ('queued','sending') ORDER BY m.queued_at,m.id LIMIT $1 FOR UPDATE OF m SKIP LOCKED) UPDATE messages m SET status='sending', claimed_at=clock_timestamp(),lease_expires_at=clock_timestamp()+interval '5 minutes',attempt_count=attempt_count+1,updated_at=now() FROM candidates q WHERE m.id=q.id RETURNING m.id,m.campaign_id,m.contact_id,m.claimed_at`,
      [Math.min(getEnv().BATCH_SIZE, remaining)],
    );
    return r.rows;
  });
}
