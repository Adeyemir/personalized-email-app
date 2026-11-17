import { it, expect } from "vitest";
import { databaseTests } from "../database";
import {
  createDraft,
  updateDraft,
  sendTest,
  getCampaign,
} from "@/lib/campaigns/service";
import { getPool } from "@/db/client";
import { testEnv } from "../fixtures/env";
databaseTests();
const values = {
  name: "Internal name",
  subject: "Hello {{first_name}}",
  body: "Hi **{{first_name}}**",
};
it("saves drafts with optimistic version checks", async () => {
  const { id } = await createDraft(values);
  expect((await updateDraft(id, { ...values, version: 1 })).version).toBe(2);
  await expect(
    updateDraft(id, { ...values, version: 1 }),
  ).rejects.toMatchObject({ status: 409 });
  expect((await getCampaign(id)).status).toBe("draft");
});
it("sends tests only to owner without contact message rows or unsubscribe capabilities", async () => {
  const { id } = await createDraft(values);
  let called = false;
  await sendTest(id, async (payload) => {
    called = true;
    expect(payload.to).toEqual([testEnv.ADMIN_EMAIL]);
    expect(payload.headers).toBeUndefined();
    expect(payload.html).toContain("Test email");
    return "test-id";
  });
  expect(called).toBe(true);
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM messages")).rows[0]
      .n,
  ).toBe(0);
});
