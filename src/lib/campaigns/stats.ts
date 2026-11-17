import "server-only";
import { z } from "zod";
import { getPool } from "@/db/client";
import { getCampaign } from "./service";
import { paging, escapeLike } from "@/lib/validation/common";
import { budget } from "@/lib/queue/claim";
export type Stats = {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  bounced: number;
  failed: number;
  unsubscribed: number;
  complained: number;
  suppressed: number;
};
export const statsSql = `count(*)::int AS total,count(*) FILTER(WHERE status IN ('queued','sending'))::int AS pending,count(*) FILTER(WHERE status='sent')::int AS sent,count(*) FILTER(WHERE status='delivered')::int AS delivered,count(*) FILTER(WHERE status='bounced')::int AS bounced,count(*) FILTER(WHERE status='failed')::int AS failed,count(*) FILTER(WHERE status='complained')::int AS complained,count(*) FILTER(WHERE status='suppressed')::int AS suppressed,count(*) FILTER(WHERE unsubscribed_at IS NOT NULL)::int AS unsubscribed`;
export async function campaignStats(id: string) {
  return (
    await getPool().query<Stats>(
      `SELECT ${statsSql} FROM messages WHERE campaign_id=$1`,
      [id],
    )
  ).rows[0];
}
export async function campaignDetail(id: string) {
  const [campaign, stats, allowance] = await Promise.all([
    getCampaign(id),
    campaignStats(id),
    budget(),
  ]);
  return { campaign, stats, allowance };
}
export type Recipient = {
  id: string;
  recipient_email: string;
  recipient_first_name: string | null;
  status: string;
  error: string | null;
  delayed_at: string | null;
  unsubscribed_at: string | null;
  sent_at: string | null;
};
export async function recipientList(id: string, input: unknown) {
  const p = paging.parse(input);
  const status = z
    .enum([
      "all",
      "pending",
      "queued",
      "sending",
      "sent",
      "delivered",
      "bounced",
      "failed",
      "complained",
      "suppressed",
      "unsubscribed",
    ])
    .parse(p.status);
  const params = [id, status, `%${escapeLike(p.search)}%`];
  const where = `campaign_id=$1 AND ($2='all' OR status::text=$2 OR ($2='pending' AND status IN ('queued','sending')) OR ($2='unsubscribed' AND unsubscribed_at IS NOT NULL)) AND (recipient_email ILIKE $3 OR coalesce(recipient_first_name,'') ILIKE $3 OR coalesce(recipient_last_name,'') ILIKE $3)`;
  const [rows, total] = await Promise.all([
    getPool().query<Recipient>(
      `SELECT id,recipient_email,recipient_first_name,status,error,delayed_at,unsubscribed_at,sent_at FROM messages WHERE ${where} ORDER BY queued_at,id LIMIT 25 OFFSET $4`,
      [...params, (p.page - 1) * 25],
    ),
    getPool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM messages WHERE ${where}`,
      params,
    ),
  ]);
  return { rows: rows.rows, total: total.rows[0].n, page: p.page };
}
export async function dashboard() {
  const [contacts, campaigns, recent, allowance] = await Promise.all([
    getPool().query<{ status: string; count: number }>(
      "SELECT status,count(*)::int AS count FROM contacts WHERE deleted_at IS NULL GROUP BY status",
    ),
    getPool().query<{ n: number }>(
      "SELECT count(*)::int AS n FROM campaigns WHERE status='sent'",
    ),
    getPool().query<{
      id: string;
      name: string;
      status: string;
      created_at: string;
    }>(
      "SELECT id,name,status,created_at FROM campaigns WHERE status<>'draft' ORDER BY created_at DESC LIMIT 5",
    ),
    budget(),
  ]);
  const latest = await Promise.all(
    recent.rows.map(async (c) => ({ ...c, stats: await campaignStats(c.id) })),
  );
  return {
    contacts: Object.fromEntries(contacts.rows.map((r) => [r.status, r.count])),
    campaignsSent: campaigns.rows[0].n,
    latest,
    allowance,
  };
}
