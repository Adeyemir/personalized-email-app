import { requirePageSession } from "@/lib/auth/server";
import { listCampaigns } from "@/lib/campaigns/service";
import { CampaignList } from "@/components/campaign-list";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requirePageSession();
  const data = await listCampaigns({
    ...(await searchParams),
    status: "draft",
  });
  return <CampaignList {...JSON.parse(JSON.stringify(data))} drafts={true} />;
}
