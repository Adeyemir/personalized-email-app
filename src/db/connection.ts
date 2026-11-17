import type { PoolConfig } from "pg";
export function connectionOptions(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // URL options cannot override certificate verification for hosted databases.
  for (const key of ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert"])
    url.searchParams.delete(key);
  return {
    connectionString: url.toString(),
    ssl: local ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 5000,
  };
}
