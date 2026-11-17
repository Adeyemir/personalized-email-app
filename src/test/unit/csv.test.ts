import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseCsv } from "@/lib/contacts/csv";
const csv = (s: string) => parseCsv(new TextEncoder().encode(s));
it("normalizes email and handles BOM, CRLF, quotes and optional columns", () => {
  const r = csv(
    '\uFEFFemail,first_name,last_name\r\n Person@Example.test ,"A, B","O""Neil"\r\n',
  );
  expect(r.valid[0]).toEqual({
    email: "person@example.test",
    first_name: "A, B",
    last_name: 'O"Neil',
  });
  expect(csv("email\na@example.test").valid).toHaveLength(1);
});
it("accepts Email, First Name, Last Name with header whitespace", () => {
  const r = csv(
    "Email, First Name, Last Name\n ALEX@example.test ,Alex,Morgan",
  );
  expect(r.valid).toEqual([
    { email: "alex@example.test", first_name: "Alex", last_name: "Morgan" },
  ]);
  expect(r.ignoredColumns).toEqual([]);
  expect(r.warnings).toEqual([]);
});
it.each(["Email", "E-mail", "EMAIL ADDRESS", " Mail ", "e_mAiL-AdDreSS"])(
  "recognizes email alias %s",
  (header) => {
    expect(csv(`${header}\na@example.test`).valid[0].email).toBe(
      "a@example.test",
    );
  },
);
it.each([
  "First Name",
  "firstname",
  "FIRST",
  "Given Name",
  "first_name",
  "GIVEN-NAME",
])("recognizes first-name alias %s", (header) => {
  expect(csv(`email,${header}\na@example.test,Alex`).valid[0].first_name).toBe(
    "Alex",
  );
});
it.each([
  "Last Name",
  "lastname",
  "LAST",
  "Surname",
  "Family Name",
  "last_name",
  "FAMILY-NAME",
])("recognizes last-name alias %s", (header) => {
  expect(csv(`email,${header}\na@example.test,Morgan`).valid[0].last_name).toBe(
    "Morgan",
  );
});
it("accepts the nine-column people-100.csv format and lists every ignored column", () => {
  const r = parseCsv(
    readFileSync(new URL("../fixtures/people-100.csv", import.meta.url)),
  );
  expect(r.valid).toHaveLength(100);
  expect(r.invalid).toBe(0);
  expect(r.duplicates).toBe(0);
  expect(r.valid[0]).toEqual({
    email: "person001@example.test",
    first_name: "Person001",
    last_name: "Example",
  });
  expect(r.ignoredColumns).toEqual([
    "Index",
    "User Id",
    "Sex",
    "Phone",
    "Date of birth",
    "Job Title",
  ]);
});
it("ignores arbitrary columns without validating their values as contacts", () => {
  const r = csv(
    'Email,Phone,Sex,Job Title\na@example.test,"123,456",X,Example',
  );
  expect(r.valid).toHaveLength(1);
  expect(r.ignoredColumns).toEqual(["Phone", "Sex", "Job Title"]);
});
it("shows discovered headers and accepted aliases when no email column matches", () => {
  try {
    csv(" Name , Phone , Sex \nAlex,123,X");
    throw new Error("Expected a missing-email error");
  } catch (error) {
    expect((error as Error).message).toContain("No email column found.");
    expect((error as Error).message).toContain(
      "Headers found: Name, Phone, Sex.",
    );
    expect((error as Error).message).toContain(
      "Accepted email headers: email, e-mail, email address, mail.",
    );
  }
});
it("uses the first duplicate header or alias for every field and warns", () => {
  const r = csv(
    "Email,E-mail,First,Given Name,Last Name,Surname\nfirst@example.test,second@example.test,Alex,Other,Morgan,Ignored",
  );
  expect(r.valid).toEqual([
    { email: "first@example.test", first_name: "Alex", last_name: "Morgan" },
  ]);
  expect(r.warnings).toHaveLength(3);
  expect(r.warnings[0]).toContain('Using "Email" (column 1)');
  expect(r.warnings[0]).toContain('ignoring "E-mail" (column 2)');
  expect(r.ignoredColumns).toEqual(["E-mail", "Given Name", "Surname"]);
  const exact = csv("email,email\nfirst@example.test,second@example.test");
  expect(exact.valid[0].email).toBe("first@example.test");
  expect(exact.warnings).toHaveLength(1);
});
it("does not fall back to the second email column when the first is empty", () => {
  const r = csv("Email,Mail\n,second@example.test");
  expect(r.valid).toHaveLength(0);
  expect(r.invalid).toBe(1);
});
it("strips BOM, trims quoted header whitespace and ignores case/separators", () => {
  const r = csv(
    '\uFEFF " E-MAIL ADDRESS " , " Given_Name " , FAMILY-NAME\r\na@example.test,Alex,Morgan',
  );
  expect(r.valid[0]).toEqual({
    email: "a@example.test",
    first_name: "Alex",
    last_name: "Morgan",
  });
});
it("classifies duplicate and invalid rows without counting them twice", () => {
  const r = csv("email\na@example.test\nA@example.test\nbad\n");
  expect(r.valid).toHaveLength(1);
  expect(r.duplicates).toBe(1);
  expect(r.invalid).toBe(1);
});
it("parses quoted embedded newlines but rejects them in names", () => {
  expect(csv('email,first_name\na@example.test,"line\none"').invalid).toBe(1);
});
it.each(['email\n"unclosed', 'email\n"a"junk', "first_name\na"])(
  "rejects malformed CSV or a missing email column: %s",
  (s) => {
    expect(() => csv(s)).toThrow();
  },
);
it("enforces bytes and data-row limits", () => {
  expect(() => parseCsv(new Uint8Array(1024 * 1024 + 1))).toThrow();
  expect(() =>
    csv(
      "email\n" +
        Array.from({ length: 5001 }, (_, i) => `a${i}@example.test`).join("\n"),
    ),
  ).toThrow("5,000");
});
