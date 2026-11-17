import { spawn } from "node:child_process";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { testEnv } from "../src/test/fixtures/env";

// Deliberately synthetic credentials; this command never loads real sending keys.
const url = new URL(testEnv.DATABASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  throw new Error("The demo preview requires local Postgres.");
}
url.pathname = "/postgres";
const admin = new Pool({ connectionString: url.toString() });
try {
  if (
    !(
      await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [
        "irgbs_preview",
      ])
    ).rowCount
  ) {
    await admin.query("CREATE DATABASE irgbs_preview");
  }
} finally {
  await admin.end();
}
url.pathname = "/irgbs_preview";
const pool = new Pool({ connectionString: url.toString() });
try {
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
} finally {
  await pool.end();
}
console.log(
  "Demo preview: http://localhost:3107 · sending credentials are not configured.",
);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3107",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ...testEnv,
      DATABASE_URL: url.toString(),
      NODE_ENV: "development",
      APP_NAME: "Irgbs",
      APP_URL: "http://localhost:3107",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
process.on("SIGTERM", () => server.kill("SIGTERM"));
process.on("SIGINT", () => server.kill("SIGTERM"));
server.on("exit", (code) => process.exit(code ?? 0));
