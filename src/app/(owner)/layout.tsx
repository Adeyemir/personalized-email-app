import { requirePageSession } from "@/lib/auth/server";
import { getEnv } from "@/lib/env";
import { AppShell } from "@/components/app-shell";
export default async function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageSession();
  const env = getEnv();
  return (
    <AppShell appName={env.APP_NAME} dailyCap={env.DAILY_SEND_CAP}>
      {children}
    </AppShell>
  );
}
