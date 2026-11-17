import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { getPool } from "@/db/client";
import { consumeLimits } from "@/lib/auth/rate-limit";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { GET as sessionRoute } from "@/app/api/auth/session/route";
import { testEnv, testPassword } from "../fixtures/env";

beforeAll(async () => {
  if (!new URL(testEnv.DATABASE_URL).pathname.endsWith("_test"))
    throw new Error(
      "Integration tests require a dedicated database whose name ends in _test",
    );
  await migrate(drizzle(getPool()), { migrationsFolder: "./drizzle" });
});
beforeEach(async () => {
  await getPool().query("TRUNCATE rate_limit_buckets");
});
afterAll(async () => {
  await getPool().end();
});

describe("Postgres migrations and constraints", () => {
  it("creates the core tables and approved image/template storage", async () => {
    const result = await getPool().query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(result.rows.map((r) => r.tablename)).toEqual([
      "campaigns",
      "contacts",
      "email_assets",
      "email_templates",
      "messages",
      "rate_limit_buckets",
      "webhook_events",
    ]);
  });
  it("rejects non-normalized emails and enforces recipient uniqueness", async () => {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      await client.query("SAVEPOINT check_email");
      await expect(
        client.query(
          "INSERT INTO contacts(email, consented_at) VALUES ($1, now())",
          [" Upper@Example.test "],
        ),
      ).rejects.toMatchObject({ code: "23514" });
      await client.query("ROLLBACK TO SAVEPOINT check_email");
      const contact = await client.query(
        "INSERT INTO contacts(email, consented_at) VALUES ($1, now()) RETURNING id",
        [`${randomUUID()}@example.test`],
      );
      const campaign = await client.query(
        "INSERT INTO campaigns(name, subject, body) VALUES ('test', 'subject', 'body') RETURNING id",
      );
      const params = [
        campaign.rows[0].id,
        contact.rows[0].id,
        `${randomUUID()}@example.test`,
        "a".repeat(43),
      ];
      await client.query(
        "INSERT INTO messages(campaign_id, contact_id, recipient_email, unsubscribe_token) VALUES ($1,$2,$3,$4)",
        params,
      );
      await expect(
        client.query(
          "INSERT INTO messages(campaign_id, contact_id, recipient_email, unsubscribe_token) VALUES ($1,$2,$3,$4)",
          [...params.slice(0, 3), "b".repeat(43)],
        ),
      ).rejects.toMatchObject({ code: "23505" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});

describe("persistent rate limiting", () => {
  it("allows exactly the limit across simultaneous database connections", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        consumeLimits([{ key: "parallel-client", limit: 5 }]),
      ),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    const rows = await getPool().query(
      "SELECT key_hash, attempts FROM rate_limit_buckets",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].attempts).toBe(12);
    expect(rows.rows[0].key_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(rows.rows[0].key_hash).not.toContain("parallel-client");
  });
  it("enforces a shared account ceiling across rotating client identifiers", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        consumeLimits([
          { key: "account", limit: 6 },
          { key: `client-${i}`, limit: 5 },
        ]),
      ),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(6);
  });
});
function login(email: string, password: string, origin = testEnv.APP_URL) {
  return loginRoute(
    new NextRequest(`${testEnv.APP_URL}/api/auth/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  );
}
describe("owner login with real persistent throttling", () => {
  it("sets an httpOnly session and authorizes a separate protected handler", async () => {
    const response = await login(" OWNER@example.test ", testPassword);
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain(testPassword);
    expect(cookie).not.toContain(testEnv.ADMIN_PASSWORD_HASH);
    const session = await sessionRoute(
      new NextRequest(`${testEnv.APP_URL}/api/auth/session`, {
        headers: { Cookie: cookie.split(";")[0] },
      }),
    );
    expect(session.status).toBe(200);
    expect(await session.json()).toEqual({ owner: true });
  });
  it("returns the same error for incorrect password and account", async () => {
    const wrongPassword = await login(testEnv.ADMIN_EMAIL, "wrong");
    const wrongEmail = await login("unknown@example.test", testPassword);
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await wrongEmail.json());
  });
  it("rejects cross-origin login before database writes", async () => {
    expect(
      (await login(testEnv.ADMIN_EMAIL, testPassword, "https://evil.test"))
        .status,
    ).toBe(403);
    expect(
      (
        await getPool().query(
          "SELECT count(*)::int AS count FROM rate_limit_buckets",
        )
      ).rows[0].count,
    ).toBe(0);
  });
  it("blocks repeated login attempts with Retry-After and cannot be bypassed using forwarded IP headers", async () => {
    for (let i = 0; i < 5; i++)
      expect((await login(testEnv.ADMIN_EMAIL, "wrong")).status).toBe(401);
    const blocked = await loginRoute(
      new NextRequest(`${testEnv.APP_URL}/api/auth/login`, {
        method: "POST",
        headers: {
          Origin: testEnv.APP_URL,
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.1",
        },
        body: JSON.stringify({
          email: testEnv.ADMIN_EMAIL,
          password: testPassword,
        }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
