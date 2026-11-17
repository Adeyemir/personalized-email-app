import "server-only";
import { z } from "zod";

const headerText = z
  .string()
  .trim()
  .min(1)
  .max(254)
  .refine((s) => !/[\r\n\0]/.test(s), "Must not contain control characters");
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_NAME: headerText,
    APP_URL: z.url().refine((s) => {
      const u = new URL(s);
      return (
        ["http:", "https:"].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        u.pathname === "/" &&
        !u.search &&
        !u.hash
      );
    }, "Use an origin URL without a path, credentials, query, or fragment"),
    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (s) => ["postgres:", "postgresql:"].includes(new URL(s).protocol),
        "Must be a Postgres URL",
      ),
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD_HASH: z
      .string()
      .regex(
        /^\$2[aby]\$(?:1[2-6])\$[./A-Za-z0-9]{53}$/,
        "Use a bcrypt hash with cost 12–16",
      ),
    SESSION_SECRET: z.string().min(32).max(512),
    RESEND_API_KEY: z.string().startsWith("re_").min(8),
    RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_").min(12),
    SENDER_NAME: headerText,
    SENDER_EMAIL: email,
    REPLY_TO_EMAIL: email,
    POSTAL_ADDRESS: z.string().trim().min(1).max(1000),
    DAILY_SEND_CAP: z.coerce.number().int().min(1).max(100_000),
    BATCH_SIZE: z.coerce.number().int().min(1).max(100),
    QUEUE_SECRET: z.string().min(32).max(512),
  })
  .superRefine((v, ctx) => {
    const u = new URL(v.APP_URL);
    if (v.NODE_ENV === "production" && u.protocol !== "https:")
      ctx.addIssue({
        code: "custom",
        path: ["APP_URL"],
        message: "HTTPS required in production",
      });
    if (
      v.NODE_ENV !== "production" &&
      u.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
    )
      ctx.addIssue({
        code: "custom",
        path: ["APP_URL"],
        message: "HTTP is allowed only on loopback",
      });
    if (v.SESSION_SECRET === v.QUEUE_SECRET)
      ctx.addIssue({
        code: "custom",
        path: ["QUEUE_SECRET"],
        message: "Generate a separate queue secret",
      });
  });
export type Env = z.infer<typeof envSchema>;
export function parseEnv(values: Record<string, unknown>): Env {
  const result = envSchema.safeParse(values);
  if (!result.success) {
    const fields = [
      ...new Set(result.error.issues.map((i) => i.path.join("."))),
    ].join(", ");
    throw new Error(
      `Invalid or missing environment variables: ${fields}. Check .env.example. Values are not displayed.`,
    );
  }
  return result.data;
}
let cached: Env | undefined;
export function getEnv(): Env {
  return (cached ??= parseEnv(process.env));
}
