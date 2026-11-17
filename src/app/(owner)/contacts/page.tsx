import { requirePageSession } from "@/lib/auth/server";
import { listContacts } from "@/lib/contacts/service";
import { Contacts } from "@/components/contacts";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requirePageSession();
  return <Contacts data={await listContacts(await searchParams)} />;
}
