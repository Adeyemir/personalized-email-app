import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { getPool } from "@/db/client";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";

export type RateRule = { key: string; limit: number };
export async function consumeLimits(
  rules: RateRule[],
  windowSeconds = 900,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const now = await client.query<{ epoch: string }>(
      "SELECT extract(epoch from clock_timestamp())::text AS epoch",
    );
    const seconds = Number(now.rows[0].epoch);
    const start = Math.floor(seconds / windowSeconds) * windowSeconds;
    let allowed = true;
    // Consistent order prevents opposite lock acquisition between concurrent requests.
    const sorted = rules
      .map((rule) => ({
        ...rule,
        hash: createHmac("sha256", getEnv().SESSION_SECRET)
          .update(rule.key)
          .digest("hex"),
      }))
      .sort((a, b) => a.hash.localeCompare(b.hash));
    for (const rule of sorted) {
      const result = await client.query<{ attempts: number }>(
        `INSERT INTO rate_limit_buckets (key_hash, window_start, attempts, expires_at)
         VALUES ($1, to_timestamp($2), 1, to_timestamp($3))
         ON CONFLICT (key_hash, window_start) DO UPDATE SET attempts = LEAST(rate_limit_buckets.attempts + 1, 1000000)
         RETURNING attempts`,
        [rule.hash, start, start + windowSeconds],
      );
      if (result.rows[0].attempts > rule.limit) allowed = false;
    }
    await client.query(
      "DELETE FROM rate_limit_buckets WHERE (key_hash, window_start) IN (SELECT key_hash, window_start FROM rate_limit_buckets WHERE expires_at < now() LIMIT 100)",
    );
    await client.query("COMMIT");
    return {
      allowed,
      retryAfter: Math.max(1, Math.ceil(start + windowSeconds - seconds)),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function limitLogin(request: Request): Promise<void> {
  // Only Vercel's overwritten platform header is trusted. Other deployments use a shared bucket.
  const candidate =
    process.env.VERCEL === "1"
      ? request.headers.get("x-vercel-forwarded-for")
      : null;
  const ip = z.union([z.ipv4(), z.ipv6()]).safeParse(candidate);
  const client = ip.success ? ip.data : "shared";
  const result = await consumeLimits([
    { key: "login:account", limit: 25 },
    { key: `login:client:${client}`, limit: 5 },
  ]);
  if (!result.allowed)
    throw new HttpError(429, "Too many login attempts. Try again later.", {
      "Retry-After": String(result.retryAfter),
    });
}
