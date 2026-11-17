import { hashSync } from "bcryptjs";
export const testPassword = "synthetic-owner-password-only";
export const testEnv = {
  NODE_ENV: "test",
  APP_NAME: "Test workspace",
  APP_URL: "http://localhost:3000",
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    "postgresql://irgbs:irgbs_local_only@localhost:55432/irgbs_test",
  ADMIN_EMAIL: "owner@example.test",
  ADMIN_PASSWORD_HASH: hashSync(testPassword, 12),
  SESSION_SECRET: "test-session-secret-for-fixtures-only-111111111111",
  QUEUE_SECRET: "test-queue-secret-for-fixtures-only-222222222222",
  RESEND_API_KEY: "re_test_not_a_real_key",
  RESEND_WEBHOOK_SECRET: "whsec_dGVzdGluZy1maXh0dXJlLW5vdC1hLXJlYWwtc2VjcmV0",
  SENDER_NAME: "Test sender",
  SENDER_EMAIL: "sender@example.test",
  REPLY_TO_EMAIL: "reply@example.test",
  POSTAL_ADDRESS: "Synthetic test address",
  DAILY_SEND_CAP: "100",
  BATCH_SIZE: "10",
};
