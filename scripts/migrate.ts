import { config } from "dotenv";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectionOptions } from "../src/db/connection";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for migrations");
const pool = new Pool({ ...connectionOptions(url), max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  console.log("Database migrations applied.");
} catch {
  console.error(
    "Database migration failed. Check connectivity, credentials, and migration permissions.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
