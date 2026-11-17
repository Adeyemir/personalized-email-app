import "server-only";
import { transaction } from "@/db/transaction";
import { getPool } from "@/db/client";
import { tokenSchema } from "@/lib/validation/common";
import { HttpError } from "@/lib/http";
export async function validUnsubscribe(token: string) {
  tokenSchema.parse(token);
  return !!(
    await getPool().query("SELECT 1 FROM messages WHERE unsubscribe_token=$1", [
      token,
    ])
  ).rowCount;
}
export async function unsubscribe(token: string) {
  tokenSchema.parse(token);
  return transaction(async (c) => {
    const m = (
      await c.query<{ id: string; contact_id: string }>(
        "SELECT id,contact_id FROM messages WHERE unsubscribe_token=$1",
        [token],
      )
    ).rows[0];
    if (!m) throw new HttpError(404, "This link is unavailable.");
    await c.query("SELECT id FROM contacts WHERE id=$1 FOR UPDATE", [
      m.contact_id,
    ]);
    await c.query(
      "UPDATE contacts SET status=CASE WHEN status='complained' THEN status ELSE 'unsubscribed'::contact_status END,unsubscribed_at=coalesce(unsubscribed_at,now()),updated_at=now() WHERE id=$1",
      [m.contact_id],
    );
    await c.query(
      "UPDATE messages SET unsubscribed_at=coalesce(unsubscribed_at,now()),updated_at=now() WHERE id=$1",
      [m.id],
    );
    return { ok: true };
  });
}
