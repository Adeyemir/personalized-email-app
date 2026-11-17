import { beforeAll, afterAll, beforeEach } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getPool } from "@/db/client";
import { testEnv } from "./fixtures/env";
export function databaseTests() {
  beforeAll(async () => {
    if (!new URL(testEnv.DATABASE_URL).pathname.endsWith("_test"))
      throw new Error("Dedicated _test database required");
    await migrate(drizzle(getPool()), { migrationsFolder: "./drizzle" });
  });
  beforeEach(async () => {
    await getPool().query(
      "TRUNCATE webhook_events, messages, campaigns, contacts, rate_limit_buckets, email_templates, email_assets CASCADE",
    );
  });
  afterAll(async () => {
    await getPool().end();
  });
}
