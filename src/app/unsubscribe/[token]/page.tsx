import { validUnsubscribe } from "@/lib/unsubscribe";
import { tokenSchema } from "@/lib/validation/common";
import { Button } from "@/components/ui";
import { notFound } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!tokenSchema.safeParse(token).success || !(await validUnsubscribe(token)))
    notFound();
  return (
    <main className="mx-auto mt-20 max-w-md px-6">
      <section className="panel">
        <h1 className="text-2xl font-semibold">Unsubscribe</h1>
        <p className="my-4">
          Confirm to stop receiving emails from this sender.
        </p>
        <form method="POST" action={`/api/unsubscribe/${token}`}>
          <input type="hidden" name="List-Unsubscribe" value="One-Click" />
          <Button variant="primary">Confirm unsubscribe</Button>
        </form>
      </section>
    </main>
  );
}
