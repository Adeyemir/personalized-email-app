import "server-only";
import { getPool } from "@/db/client";
import { transaction } from "@/db/transaction";
import { claimBatch, type Claim, utcStart } from "./claim";
import { eligibleSql } from "@/lib/contacts/service";
import { emailContent } from "@/lib/email/content";
import { sendEmail, SendError, type Sender } from "@/lib/email/resend";
import type { Campaign } from "@/lib/campaigns/service";
import { getEnv } from "@/lib/env";
import { replayPending } from "@/lib/webhooks/apply";
export async function finishCampaigns() {
  await getPool().query(
    `UPDATE campaigns c SET status=CASE WHEN EXISTS(SELECT 1 FROM messages m WHERE m.campaign_id=c.id AND m.sent_at IS NOT NULL) THEN 'sent'::campaign_status WHEN EXISTS(SELECT 1 FROM messages m WHERE m.campaign_id=c.id AND m.status='failed') THEN 'failed'::campaign_status ELSE 'sent'::campaign_status END,completed_at=coalesce(completed_at,now()),updated_at=now() WHERE status IN ('queued','sending','paused') AND EXISTS(SELECT 1 FROM messages m WHERE m.campaign_id=c.id) AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','sending'))`,
  );
}
export async function takeProviderSlot(c: import("pg").PoolClient) {
  const result = await c.query(
    "INSERT INTO rate_limit_buckets(key_hash,window_start,attempts,expires_at) VALUES ($1,date_trunc('second',clock_timestamp()),1,date_trunc('second',clock_timestamp())+interval '1 second') ON CONFLICT DO NOTHING RETURNING key_hash",
    ["f".repeat(64)],
  );
  return !!result.rowCount;
}
export async function dispatch(
  claim: Claim,
  sender: Sender = sendEmail,
  deadline = Date.now() + 45000,
) {
  return transaction(async (c) => {
    // Lock order is always campaign -> contact -> message; suppression shares the contact lock.
    const campaign = (
      await c.query<Campaign>(
        "SELECT * FROM campaigns WHERE id=$1 FOR UPDATE",
        [claim.campaign_id],
      )
    ).rows[0];
    const contact = (
      await c.query(
        `SELECT *,(${eligibleSql}) AS eligible FROM contacts WHERE id=$1 FOR UPDATE`,
        [claim.contact_id],
      )
    ).rows[0];
    const message = (
      await c.query(
        "SELECT *,lease_expires_at>clock_timestamp() AS lease_valid FROM messages WHERE id=$1 FOR UPDATE",
        [claim.id],
      )
    ).rows[0];
    if (
      !message ||
      message.status !== "sending" ||
      new Date(message.claimed_at).getTime() !==
        new Date(claim.claimed_at).getTime() ||
      !message.lease_valid
    )
      return "skipped";
    if (!contact?.eligible) {
      await c.query(
        "UPDATE messages SET status='suppressed',error='Contact is no longer eligible.',error_code='contact_suppressed',updated_at=now() WHERE id=$1",
        [claim.id],
      );
      return "suppressed";
    }
    if (
      !["queued", "sending"].includes(campaign.status) ||
      Date.now() + 8500 >= deadline
    ) {
      await c.query(
        "UPDATE messages SET status='queued',claimed_at=NULL,lease_expires_at=NULL,attempt_count=greatest(attempt_count-1,0),updated_at=now() WHERE id=$1",
        [claim.id],
      );
      return "skipped";
    }
    // Every sending row already occupies capacity, including this one. Check rollover near UTC midnight.
    const clock = (
      await c.query<{ day: string; seconds: number }>(
        "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,extract(epoch from (date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC')+interval '1 day'-(clock_timestamp() AT TIME ZONE 'UTC')))::int AS seconds",
      )
    ).rows[0];
    if (clock.seconds < 15) {
      await c.query(
        "UPDATE messages SET status='queued',next_attempt_at=clock_timestamp()+interval '30 seconds',claimed_at=NULL,lease_expires_at=NULL,attempt_count=greatest(attempt_count-1,0) WHERE id=$1",
        [claim.id],
      );
      return "skipped";
    }
    const sent = (
      await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM messages WHERE sent_at >= ${utcStart}`,
      )
    ).rows[0].n;
    if (sent >= getEnv().DAILY_SEND_CAP) {
      await c.query(
        `UPDATE messages SET status='queued',next_attempt_at=(${utcStart})+interval '1 day',claimed_at=NULL,lease_expires_at=NULL,attempt_count=greatest(attempt_count-1,0) WHERE id=$1`,
        [claim.id],
      );
      return "skipped";
    }
    if (sender === sendEmail && !(await takeProviderSlot(c))) {
      await c.query(
        "UPDATE messages SET status='queued',next_attempt_at=clock_timestamp()+interval '1 second',claimed_at=NULL,lease_expires_at=NULL,attempt_count=greatest(attempt_count-1,0) WHERE id=$1",
        [claim.id],
      );
      return "skipped";
    }
    const s = campaign.sender_snapshot;
    if (!s) throw new Error("Queued campaign sender snapshot missing");
    const url = new URL(
      `/unsubscribe/${message.unsubscribe_token}`,
      s.appUrl,
    ).toString();
    const postUrl = new URL(
      `/api/unsubscribe/${message.unsubscribe_token}`,
      s.appUrl,
    ).toString();
    const rendered = await emailContent(
      campaign,
      message.recipient_first_name,
      s.postalAddress,
      s.appName,
      url,
      c,
    );
    await c.query(
      "UPDATE campaigns SET status='sending',started_at=coalesce(started_at,now()),updated_at=now() WHERE id=$1",
      [campaign.id],
    );
    try {
      const providerId = await sender(
        {
          from: `"${s.name.replace(/["\\]/g, "\\$&")}" <${s.email}>`,
          replyTo: s.replyTo,
          to: [message.recipient_email],
          ...rendered,
          headers: {
            "List-Unsubscribe": `<${postUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        },
        `message-${message.id}`,
      );
      await c.query(
        "UPDATE messages SET provider_message_id=$2,status=CASE WHEN status IN ('queued','sending') THEN 'sent'::message_status ELSE status END,sent_at=coalesce(sent_at,clock_timestamp()),error=NULL,error_code=NULL,updated_at=now() WHERE id=$1",
        [message.id, providerId],
      );
      return "sent";
    } catch (error) {
      const e =
        error instanceof SendError
          ? error
          : new SendError(
              "network_error",
              503,
              "Provider request failed or timed out.",
            );
      const retry =
        (e.status === 429 ||
          e.status >= 500 ||
          e.code === "concurrent_idempotent_requests") &&
        message.attempt_count < 4;
      const fatal =
        [401, 403].includes(e.status) ||
        (["validation_error", "invalid_api_key"].includes(e.code) &&
          /domain|api.key/i.test(e.message));
      const quota = /quota|daily.limit/i.test(e.code + " " + e.message);
      const seconds = quota
        ? Math.ceil(
            (Date.parse(clock.day + "T00:00:00Z") + 86400000 - Date.now()) /
              1000,
          )
        : Math.max(
            e.retryAfter ?? 0,
            Math.min(3600, 30 * 2 ** (message.attempt_count - 1)) +
              Math.floor(Math.random() * 10),
          );
      await c.query(
        "UPDATE messages SET status=$2::message_status,error=$3,error_code=$4,next_attempt_at=clock_timestamp()+make_interval(secs=>$5),failed_at=CASE WHEN $2::text='failed' THEN now() ELSE failed_at END,updated_at=now() WHERE id=$1",
        [
          message.id,
          retry && !fatal ? "queued" : "failed",
          e.message.slice(0, 4000),
          e.code,
          seconds,
        ],
      );
      if (fatal) {
        await c.query(
          "UPDATE campaigns SET status='failed',last_error=$2,completed_at=now(),updated_at=now() WHERE id=$1",
          [campaign.id, e.message.slice(0, 4000)],
        );
        await c.query(
          "UPDATE messages SET status='failed',error=$2,error_code='campaign_stopped',failed_at=now(),updated_at=now() WHERE campaign_id=$1 AND status IN ('queued','sending')",
          [campaign.id, `Campaign stopped: ${e.message.slice(0, 3900)}`],
        );
      }
      return retry && !fatal ? "retry" : "failed";
    }
  });
}
export async function processQueue(sender: Sender = sendEmail) {
  const deadline = Date.now() + 45000;
  await replayPending();
  const claims = await claimBatch();
  const counts: Record<string, number> = {
    claimed: claims.length,
    sent: 0,
    failed: 0,
    retry: 0,
    suppressed: 0,
    skipped: 0,
  };
  for (const claim of claims) {
    const result = await dispatch(claim, sender, deadline);
    counts[result]++;
    if (sender === sendEmail && Date.now() + 9500 < deadline)
      await new Promise((resolve) => setTimeout(resolve, 1050));
  }
  await replayPending();
  await finishCampaigns();
  await getPool().query(
    "DELETE FROM rate_limit_buckets WHERE expires_at<now()",
  );
  return counts;
}
