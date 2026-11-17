import { createHmac } from "node:crypto";
import { testEnv } from "./env";
export function signedHeaders(
  raw: string,
  id = "msg_test",
  timestamp = Math.floor(Date.now() / 1000),
) {
  const signature = createHmac(
    "sha256",
    Buffer.from(testEnv.RESEND_WEBHOOK_SECRET.slice(6), "base64"),
  )
    .update(`${id}.${timestamp}.${raw}`)
    .digest("base64");
  return new Headers({
    "svix-id": id,
    "svix-timestamp": String(timestamp),
    "svix-signature": `v1,${signature}`,
  });
}
