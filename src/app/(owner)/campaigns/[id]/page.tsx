import { z } from "zod";
import { requirePageSession } from "@/lib/auth/server";
import { campaignDetail, recipientList } from "@/lib/campaigns/stats";
import { CampaignDetail } from "@/components/campaign-detail";
import { redirect } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageSession();
  const id = z.uuid().parse((await params).id);
  const [detail, rows] = await Promise.all([
    campaignDetail(id),
    recipientList(id, {}),
  ]);
  if (detail.campaign.status === "draft") redirect(`/campaigns/${id}/edit`);
  return (
    <CampaignDetail
      initial={JSON.parse(JSON.stringify(detail))}
      recipients={JSON.parse(JSON.stringify(rows))}
    />
  );
}
