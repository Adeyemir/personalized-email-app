import { requirePageSession } from "@/lib/auth/server";
import { getEnv } from "@/lib/env";
import { Compose } from "@/components/compose";
export default async function Page() {
  await requirePageSession();
  return (
    <Compose
      brandName={getEnv().APP_NAME}
      postal={getEnv().POSTAL_ADDRESS}
      sender={{ name: getEnv().SENDER_NAME, email: getEnv().SENDER_EMAIL }}
    />
  );
}
