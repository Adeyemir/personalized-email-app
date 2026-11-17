import { describe, it, expect } from "vitest";
import { parseEnv } from "@/lib/env";
import { testEnv } from "../fixtures/env";
import nextEnv from "@next/env";
describe("environment validation", () => {
  it("preserves escaped bcrypt dollar signs through the actual Next.js env loader", () => {
    const escaped = testEnv.ADMIN_PASSWORD_HASH.replaceAll("$", "\\$");
    const [, parsed] = nextEnv.processEnv(
      [
        {
          path: ".env",
          contents: `IRGBS_HASH_ROUNDTRIP='${escaped}'`,
          env: {},
        },
      ],
      undefined,
      { info() {}, error() {} },
      true,
    );
    expect(parsed?.IRGBS_HASH_ROUNDTRIP).toBe(testEnv.ADMIN_PASSWORD_HASH);
    delete process.env.IRGBS_HASH_ROUNDTRIP;
  });
  it("parses valid env and normalizes header emails", () => {
    expect(
      parseEnv({ ...testEnv, ADMIN_EMAIL: " OWNER@example.test " }).ADMIN_EMAIL,
    ).toBe("owner@example.test");
    expect(parseEnv(testEnv).DAILY_SEND_CAP).toBe(100);
  });
  it.each([
    "SESSION_SECRET",
    "QUEUE_SECRET",
    "ADMIN_PASSWORD_HASH",
    "DATABASE_URL",
    "RESEND_WEBHOOK_SECRET",
  ])("rejects missing %s without exposing values", (key) => {
    const bad = { ...testEnv, [key]: undefined };
    expect(() => parseEnv(bad)).toThrow(key);
    try {
      parseEnv(bad);
    } catch (error) {
      expect(String(error)).not.toContain(testEnv.ADMIN_PASSWORD_HASH);
      expect(String(error)).not.toContain(testEnv.SESSION_SECRET);
    }
  });
  it("rejects unsafe URLs and header injection", () => {
    for (const url of [
      "https://app.test/path",
      "https://owner:password@app.test",
      "https://app.test/?q=1",
      "javascript:alert(1)",
    ])
      expect(() => parseEnv({ ...testEnv, APP_URL: url })).toThrow("APP_URL");
    expect(() =>
      parseEnv({ ...testEnv, SENDER_NAME: "sender\r\nBcc: bad@example.test" }),
    ).toThrow("SENDER_NAME");
    expect(() => parseEnv({ ...testEnv, NODE_ENV: "production" })).toThrow(
      "APP_URL",
    );
    expect(() =>
      parseEnv({ ...testEnv, BATCH_SIZE: "0", DAILY_SEND_CAP: "1.5" }),
    ).toThrow();
  });
});
