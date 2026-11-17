import { it, expect } from "vitest";
import { connectionOptions } from "@/db/connection";
it("verifies hosted Postgres certificates even when a URL requests weaker TLS", () => {
  const options = connectionOptions(
    "postgresql://owner:password@db.example.test/app?sslmode=disable",
  );
  expect(options.ssl).toEqual({ rejectUnauthorized: true });
  expect(options.connectionString).not.toContain("sslmode");
  expect(connectionOptions("postgresql://local:local@127.0.0.1/app").ssl).toBe(
    false,
  );
});
