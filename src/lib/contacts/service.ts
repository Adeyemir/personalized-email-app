import "server-only";
import { and, eq, isNull, ilike, or, desc, count } from "drizzle-orm";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { getPool, getDb } from "@/db/client";
import { transaction } from "@/db/transaction";
import { contacts } from "@/db/schema";
import {
  contactInput,
  contactEdit,
  paging,
  escapeLike,
} from "@/lib/validation/common";
import { parseCsv } from "./csv";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { constantTimeEqual } from "@/lib/security/secrets";
export const eligibleSql =
  "status = 'active' AND deleted_at IS NULL AND unsubscribed_at IS NULL AND bounced_at IS NULL AND complained_at IS NULL AND suppressed_at IS NULL";
export async function listRecipientChoices(input: unknown) {
  const p = paging.omit({ status: true }).strict().parse(input);
  const search = `%${escapeLike(p.search)}%`;
  const filter = `${eligibleSql} AND (email ILIKE $1 OR coalesce(first_name,'') ILIKE $1 OR coalesce(last_name,'') ILIKE $1)`;
  const [rows, total] = await Promise.all([
    getPool().query<{
      id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
    }>(
      `SELECT id,email,first_name,last_name FROM contacts WHERE ${filter} ORDER BY created_at DESC,id LIMIT 25 OFFSET $2`,
      [search, (p.page - 1) * 25],
    ),
    getPool().query<{ total: number }>(
      `SELECT count(*)::int AS total FROM contacts WHERE ${filter}`,
      [search],
    ),
  ]);
  return { rows: rows.rows, total: total.rows[0].total, page: p.page };
}
export async function listContacts(input: unknown) {
  const p = paging.parse(input);
  const status = z
    .enum([
      "all",
      "active",
      "unsubscribed",
      "bounced",
      "complained",
      "suppressed",
    ])
    .parse(p.status);
  const filter = and(
    isNull(contacts.deletedAt),
    status === "all" ? undefined : eq(contacts.status, status),
    p.search
      ? or(
          ilike(contacts.email, `%${escapeLike(p.search)}%`),
          ilike(contacts.firstName, `%${escapeLike(p.search)}%`),
          ilike(contacts.lastName, `%${escapeLike(p.search)}%`),
        )
      : undefined,
  );
  const db = getDb();
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: contacts.id,
        email: contacts.email,
        first_name: contacts.firstName,
        last_name: contacts.lastName,
        status: contacts.status,
      })
      .from(contacts)
      .where(filter)
      .orderBy(desc(contacts.createdAt), contacts.id)
      .limit(25)
      .offset((p.page - 1) * 25),
    db.select({ total: count() }).from(contacts).where(filter),
  ]);
  return { rows, total: totals[0].total, page: p.page };
}
export async function addContact(input: unknown) {
  const data = contactInput.parse(input);
  const result = await getDb()
    .insert(contacts)
    .values({
      email: data.email,
      firstName: data.first_name || null,
      lastName: data.last_name || null,
      consentedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: contacts.id });
  if (!result.length)
    throw new HttpError(
      409,
      "This address already exists, including suppressed or deleted records.",
    );
  return result[0];
}
export async function editContact(id: string, input: unknown) {
  const data = contactEdit.parse(input);
  return transaction(async (c) => {
    const row = await c.query(
      "SELECT * FROM contacts WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!row.rowCount) throw new HttpError(404, "Contact not found.");
    if (
      row.rows[0].email !== data.email &&
      (row.rows[0].status !== "active" ||
        (
          await c.query("SELECT 1 FROM messages WHERE contact_id=$1 LIMIT 1", [
            id,
          ])
        ).rowCount)
    )
      throw new HttpError(
        409,
        "Addresses with message history or suppression cannot be changed. Delete and add a corrected address.",
      );
    try {
      await c.query(
        "UPDATE contacts SET email=$2, first_name=$3, last_name=$4, updated_at=now() WHERE id=$1",
        [id, data.email, data.first_name || null, data.last_name || null],
      );
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new HttpError(409, "That email already exists.");
      throw error;
    }
    return { ok: true };
  });
}
export async function deleteContact(id: string) {
  return transaction(async (c) => {
    await c.query("SELECT id FROM contacts WHERE id=$1 FOR UPDATE", [id]);
    const result = await c.query(
      "UPDATE contacts SET deleted_at=coalesce(deleted_at,now()), updated_at=now() WHERE id=$1 RETURNING id",
      [id],
    );
    if (!result.rowCount) throw new HttpError(404, "Contact not found.");
    return { ok: true };
  });
}
export async function importContacts(
  bytes: Uint8Array,
  consent: boolean,
  dryRun: boolean,
  confirmation?: string,
) {
  if (consent !== true)
    throw new HttpError(400, "Consent confirmation is required.");
  let parsed: ReturnType<typeof parseCsv>;
  try {
    parsed = parseCsv(bytes);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  return transaction(async (c) => {
    // Serialize import confirmations; unique email still protects concurrent single adds.
    await c.query("SELECT pg_advisory_xact_lock(80201)");
    const emails = parsed.valid.map((r) => r.email);
    const existing = await c.query<{ email: string }>(
      "SELECT email FROM contacts WHERE email=ANY($1::text[])",
      [emails],
    );
    const known = new Set(existing.rows.map((r) => r.email));
    const rows = parsed.valid.filter((r) => !known.has(r.email));
    const counts = {
      valid: rows.length,
      duplicate: parsed.duplicates + known.size,
      invalid: parsed.invalid,
      total: parsed.total,
    };
    const digest = createHash("sha256").update(bytes).digest("hex");
    const token = createHmac("sha256", getEnv().SESSION_SECRET)
      .update(JSON.stringify({ digest, counts }))
      .digest("hex");
    if (dryRun)
      return {
        ...counts,
        confirmation: token,
        sample: rows.slice(0, 5),
        errors: parsed.errors,
        ignoredColumns: parsed.ignoredColumns,
        warnings: parsed.warnings,
      };
    if (!confirmation || !constantTimeEqual(confirmation, token))
      throw new HttpError(
        409,
        "The file or duplicate counts changed. Preview again before importing.",
      );
    const result = await c.query(
      `INSERT INTO contacts(email, first_name, last_name, consented_at) SELECT email, nullif(first_name,''), nullif(last_name,''), now() FROM jsonb_to_recordset($1::jsonb) AS x(email text, first_name text, last_name text) ON CONFLICT(email) DO NOTHING RETURNING id`,
      [JSON.stringify(rows)],
    );
    return {
      ...counts,
      confirmation: token,
      imported: result.rowCount,
      sample: [],
      errors: parsed.errors,
      ignoredColumns: parsed.ignoredColumns,
      warnings: parsed.warnings,
    };
  });
}
export async function activeCount() {
  return (
    await getPool().query<{ count: number }>(
      `SELECT count(*)::int AS count FROM contacts WHERE ${eligibleSql}`,
    )
  ).rows[0].count;
}
