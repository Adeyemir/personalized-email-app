import { z } from "zod";
import { requirePageSession } from "@/lib/auth/server";
import { getCampaign } from "@/lib/campaigns/service";
import { getEnv } from "@/lib/env";
import { Compose } from "@/components/compose";
import { redirect } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageSession();
  const c = await getCampaign(z.uuid().parse((await params).id));
  if (c.status !== "draft") redirect(`/campaigns/${c.id}`);
  return (
    <Compose
      initial={{
        ...c,
        recipientSelection: c.recipient_selection,
        design: c.email_design,
        document: c.body_document,
      }}
      brandName={getEnv().APP_NAME}
      postal={getEnv().POSTAL_ADDRESS}
      sender={{ name: getEnv().SENDER_NAME, email: getEnv().SENDER_EMAIL }}
    />
  );
}
