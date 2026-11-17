import "server-only";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";
import { connectionOptions } from "./connection";

const shared = globalThis as unknown as { irgbsPool?: Pool };
export function getPool(): Pool {
  if (!shared.irgbsPool) {
    shared.irgbsPool = new Pool({
      ...connectionOptions(getEnv().DATABASE_URL),
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 20_000,
      statement_timeout: 15_000,
    });
    shared.irgbsPool.on("error", () =>
      console.error("Database connection error"),
    );
  }
  return shared.irgbsPool;
}
export function getDb() {
  return drizzle(getPool(), { schema });
}
