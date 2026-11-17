import { z } from "zod";
import { normalizedEmail, nameField } from "@/lib/validation/common";
export const MAX_CSV_BYTES = 1024 * 1024;
export const MAX_CSV_ROWS = 5000;
const rowSchema = z.object({
  email: normalizedEmail,
  first_name: nameField,
  last_name: nameField,
});
export type ContactRow = z.infer<typeof rowSchema>;
export const CSV_HEADER_ALIASES = {
  email: ["email", "e-mail", "email address", "mail"],
  first_name: ["first name", "firstname", "first", "given name"],
  last_name: ["last name", "lastname", "last", "surname", "family name"],
} as const;
function normalizeHeader(header: string) {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}
const headerAliases = new Map<string, keyof ContactRow>();
for (const field of Object.keys(CSV_HEADER_ALIASES) as (keyof ContactRow)[]) {
  for (const alias of CSV_HEADER_ALIASES[field])
    headerAliases.set(normalizeHeader(alias), field);
}
export function parseCsv(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_CSV_BYTES)
    throw new Error("CSV must be between 1 byte and 1 MiB.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true })
      .decode(bytes)
      .replace(/^\uFEFF/, "");
  } catch {
    throw new Error("CSV must use UTF-8 encoding.");
  }
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  function endField() {
    row.push(field);
    field = "";
    closed = false;
  }
  function endRow() {
    endField();
    if (row.some((v) => v.trim())) records.push(row);
    row = [];
    if (records.length > MAX_CSV_ROWS + 1)
      throw new Error("CSV exceeds 5,000 data rows.");
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
      continue;
    }
    if (c === ",") endField();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else if (c === '"' && !field.trim() && !closed) {
      field = "";
      quoted = true;
    } else if (closed && (c === " " || c === "\t")) continue;
    else if (closed || c === '"') throw new Error("Malformed CSV quoting.");
    else field += c;
  }
  if (quoted) throw new Error("CSV has an unclosed quoted field.");
  if (field || row.length || closed) endRow();
  const headers = records.shift()?.map((value) => value.trim()) ?? [];
  const indices: Partial<Record<keyof ContactRow, number>> = {};
  const ignoredColumns: string[] = [];
  const warnings: string[] = [];
  for (const [index, header] of headers.entries()) {
    const field = headerAliases.get(normalizeHeader(header));
    const displayName = header || `(blank column ${index + 1})`;
    if (!field) {
      ignoredColumns.push(displayName);
    } else if (indices[field] !== undefined) {
      const first = indices[field];
      ignoredColumns.push(displayName);
      warnings.push(
        `Multiple columns match ${field}. Using "${headers[first]}" (column ${first + 1}); ignoring "${displayName}" (column ${index + 1}).`,
      );
    } else {
      indices[field] = index;
    }
  }
  if (indices.email === undefined) {
    const found = headers.length
      ? headers
          .map((header, index) => header || `(blank column ${index + 1})`)
          .join(", ")
      : "(none)";
    throw new Error(
      `No email column found. Headers found: ${found}. Accepted email headers: ${CSV_HEADER_ALIASES.email.join(", ")}. Header matching ignores case, spaces, underscores, and hyphens.`,
    );
  }
  const valid: ContactRow[] = [];
  const sample: { row: number; error: string }[] = [];
  let invalid = 0;
  let duplicates = 0;
  const seen = new Set<string>();
  for (const [i, values] of records.entries()) {
    const result =
      values.length === headers.length
        ? rowSchema.safeParse({
            email: values[indices.email],
            first_name:
              indices.first_name !== undefined
                ? values[indices.first_name]
                : "",
            last_name:
              indices.last_name !== undefined ? values[indices.last_name] : "",
          })
        : null;
    if (!result?.success) {
      invalid++;
      if (sample.length < 20)
        sample.push({
          row: i + 2,
          error: "Invalid email, name, or column count.",
        });
    } else if (seen.has(result.data.email)) duplicates++;
    else {
      seen.add(result.data.email);
      valid.push(result.data);
    }
  }
  return {
    valid,
    invalid,
    duplicates,
    errors: sample,
    total: records.length,
    ignoredColumns,
    warnings,
  };
}
