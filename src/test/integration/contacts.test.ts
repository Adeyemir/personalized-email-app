import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { databaseTests } from "../database";
import {
  addContact,
  editContact,
  deleteContact,
  listContacts,
  importContacts,
} from "@/lib/contacts/service";
import { getPool } from "@/db/client";
databaseTests();
const bytes = new TextEncoder().encode(
  "email,first_name\na@example.test,A\nA@example.test,B\nbad,C\nb@example.test,B",
);
it("requires consent and preview confirmation, handles duplicates, and preserves suppression", async () => {
  await expect(importContacts(bytes, false, true)).rejects.toMatchObject({
    status: 400,
  });
  const { id } = await addContact({ email: "A@example.test", consent: true });
  await getPool().query(
    "UPDATE contacts SET status='unsubscribed',unsubscribed_at=now() WHERE id=$1",
    [id],
  );
  const preview = await importContacts(bytes, true, true);
  expect(preview).toMatchObject({ valid: 1, duplicate: 2, invalid: 1 });
  await expect(
    importContacts(bytes, true, false, "forged"),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    await importContacts(bytes, true, false, preview.confirmation),
  ).toMatchObject({ imported: 1 });
  expect(
    (await getPool().query("SELECT status FROM contacts WHERE id=$1", [id]))
      .rows[0].status,
  ).toBe("unsubscribed");
  await expect(
    importContacts(bytes, true, false, preview.confirmation),
  ).rejects.toMatchObject({ status: 409 });
});
it("rejects duplicates including soft deleted contacts and never changes suppressed email", async () => {
  const { id } = await addContact({ email: "a@example.test", consent: true });
  await getPool().query("UPDATE contacts SET status='bounced' WHERE id=$1", [
    id,
  ]);
  await expect(
    editContact(id, { email: "new@example.test" }),
  ).rejects.toMatchObject({ status: 409 });
  await deleteContact(id);
  expect((await listContacts({})).total).toBe(0);
  await expect(
    addContact({ email: "a@example.test", consent: true }),
  ).rejects.toMatchObject({ status: 409 });
});
it("uses database uniqueness for concurrent single adds", async () => {
  const results = await Promise.allSettled([
    addContact({ email: "a@example.test", consent: true }),
    addContact({ email: "A@example.test", consent: true }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});

it("returns ignored columns and duplicate-header warnings in preview and confirmation", async () => {
  const file = new TextEncoder().encode(
    "Email,Mail,First Name,Phone,Sex,Job Title\nfirst@example.test,second@example.test,Alex,123,X,Example",
  );
  const preview = await importContacts(file, true, true);
  expect(preview).toMatchObject({
    valid: 1,
    ignoredColumns: ["Mail", "Phone", "Sex", "Job Title"],
  });
  expect(preview.warnings).toHaveLength(1);
  const result = await importContacts(file, true, false, preview.confirmation);
  expect(result.ignoredColumns).toEqual(preview.ignoredColumns);
  expect(result.warnings).toEqual(preview.warnings);
  const stored = (
    await getPool().query("SELECT email,first_name FROM contacts")
  ).rows;
  expect(stored).toEqual([{ email: "first@example.test", first_name: "Alex" }]);
});
it("previews and imports a synthetic people-100.csv without keeping extra columns", async () => {
  const bytes = readFileSync(
    new URL("../fixtures/people-100.csv", import.meta.url),
  );
  const preview = await importContacts(bytes, true, true);
  expect(preview.valid).toBe(100);
  expect(preview.ignoredColumns).toContain("Job Title");
  expect(
    await importContacts(bytes, true, false, preview.confirmation),
  ).toMatchObject({ imported: 100 });
  expect(
    (await getPool().query("SELECT count(*)::int AS n FROM contacts")).rows[0]
      .n,
  ).toBe(100);
});
