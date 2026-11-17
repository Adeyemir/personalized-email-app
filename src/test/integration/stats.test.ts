import { it, expect } from "vitest";
import { databaseTests } from "../database";
import { addContact } from "@/lib/contacts/service";
import { createDraft } from "@/lib/campaigns/service";
import { enqueue } from "@/lib/queue/enqueue";
import { campaignStats, recipientList, dashboard } from "@/lib/campaigns/stats";
import { getPool } from "@/db/client";
databaseTests();
it("reconciles delivery counts while keeping unsubscribed as an overlapping metric", async () => {
  for (let i = 0; i < 3; i++)
    await addContact({ email: `p${i}@example.test`, consent: true });
  const { id } = await createDraft({ name: "n", subject: "s", body: "b" });
  await enqueue(id, { count: 3, version: 1, confirmed: true });
  const rows = (await getPool().query("SELECT id FROM messages ORDER BY id"))
    .rows;
  await getPool().query(
    "UPDATE messages SET status='delivered',sent_at=now(),delivered_at=now(),unsubscribed_at=now() WHERE id=$1",
    [rows[0].id],
  );
  await getPool().query(
    "UPDATE messages SET status='failed',error='reason' WHERE id=$1",
    [rows[1].id],
  );
  expect(await campaignStats(id)).toMatchObject({
    total: 3,
    pending: 1,
    delivered: 1,
    failed: 1,
    unsubscribed: 1,
  });
  expect((await recipientList(id, { status: "failed" })).rows[0].error).toBe(
    "reason",
  );
  expect(
    (await recipientList(id, { search: "p", status: "unsubscribed" })).total,
  ).toBe(1);
  expect((await dashboard()).latest).toHaveLength(1);
});
