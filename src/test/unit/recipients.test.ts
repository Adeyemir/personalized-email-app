import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  recipientSelection,
  MAX_SELECTED_CONTACTS,
} from "@/lib/campaigns/recipients";
import { campaignInput, draftUpdate } from "@/lib/campaigns/validation";

it("requires explicit valid unique contacts in selected mode", () => {
  const id = randomUUID();
  for (const input of [
    { mode: "selected", contactIds: [] },
    { mode: "selected" },
    { mode: "selected", contactIds: [id, id] },
    { mode: "selected", contactIds: [id, id.toUpperCase()] },
    { mode: "selected", contactIds: ["not-a-uuid"] },
    { mode: "all", contactIds: [id] },
    { mode: "everyone" },
    {
      mode: "selected",
      contactIds: Array.from({ length: MAX_SELECTED_CONTACTS + 1 }, () =>
        randomUUID(),
      ),
    },
  ])
    expect(recipientSelection.safeParse(input).success).toBe(false);
  expect(
    recipientSelection.parse({ mode: "selected", contactIds: [id] }),
  ).toEqual({ mode: "selected", contactIds: [id] });
});

it("defaults new drafts to all without resetting recipient choices on legacy edits", () => {
  const content = { name: "Draft", subject: "Subject", body: "Body" };
  expect(campaignInput.parse(content).recipientSelection).toEqual({
    mode: "all",
  });
  expect(
    draftUpdate.parse({ ...content, version: 1 }).recipientSelection,
  ).toBeUndefined();
});
