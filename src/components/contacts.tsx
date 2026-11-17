"use client";
import { useState, useRef, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Upload,
  Search,
  Users,
  SquarePen,
  Trash2,
  FileSpreadsheet,
  Check,
  Copy,
  AlertCircle,
  ArrowRight,
  Info,
} from "lucide-react";
import { api } from "./client-api";
import {
  Button,
  PageHeading,
  StatusBadge,
  EmptyState,
  Notice,
  Avatar,
  Pagination,
} from "./ui";
import { Modal } from "./modal";
type Row = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  status: string;
};
type Preview = {
  valid: number;
  duplicate: number;
  invalid: number;
  total: number;
  confirmation: string;
  ignoredColumns: string[];
  warnings: string[];
  sample: { email: string; first_name: string }[];
  errors: { row: number; error: string }[];
};
export function Contacts({
  data,
}: {
  data: { rows: Row[]; total: number; page: number };
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Row | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [modal, setModal] = useState<"contact" | "import" | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  function navigate(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (!v || v === "all" || (k === "page" && v === "1")) next.delete(k);
      else next.set(k, v);
    }
    router.push(`/contacts${next.size ? "?" + next.toString() : ""}`);
  }
  function openContact(row: Row | null = null) {
    setEdit(row);
    setError("");
    setModal("contact");
  }
  function chooseFile(selected: File | null) {
    setPreview(null);
    setError("");
    if (selected && (!selected.size || selected.size > 1024 * 1024)) {
      setError("Choose a CSV between 1 byte and 1 MiB.");
      setFile(null);
    } else setFile(selected);
  }
  async function work(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    await work(async () => {
      await api(edit ? `/api/contacts/${edit.id}` : "/api/contacts", {
        method: edit ? "PATCH" : "POST",
        body: JSON.stringify({
          ...values,
          ...(!edit ? { consent: true } : {}),
        }),
      });
      form.reset();
      setEdit(null);
      setModal(null);
      setNotice("Contact saved.");
    });
  }
  async function upload(dryRun: boolean) {
    await work(async () => {
      if (!file || !consent)
        throw new Error("Choose a CSV and confirm consent.");
      const form = new FormData();
      form.set("file", file);
      form.set("consent", "true");
      form.set("dryRun", String(dryRun));
      if (!dryRun && preview) form.set("confirmation", preview.confirmation);
      const r = await api<Preview & { imported?: number }>(
        "/api/contacts/import",
        { method: "POST", body: form },
      );
      if (dryRun) setPreview(r);
      else {
        setPreview(null);
        setFile(null);
        setConsent(false);
        setModal(null);
        setNotice(`Imported ${r.imported} contacts.`);
      }
    });
  }
  const activeStatus = params.get("status") ?? "all";
  const hasFilters = !!params.get("search") || activeStatus !== "all";
  return (
    <div className="space-y-5">
      <PageHeading
        title={
          <span className="flex items-center gap-3">
            Contacts
            <span className="page-count">{data.total.toLocaleString()}</span>
          </span>
        }
        description="The people on the other side of your next email."
        actions={
          <>
            <Button
              onClick={() => {
                setError("");
                setModal("import");
              }}
            >
              <Upload size={14} />
              Import contacts
            </Button>
            <Button variant="primary" onClick={() => openContact()}>
              <Plus size={15} />
              Add contact
            </Button>
          </>
        }
      />
      {notice && <Notice>{notice}</Notice>}
      {error && !modal && !deleting && <Notice error>{error}</Notice>}
      <section className="surface overflow-hidden">
        <div className="table-toolbar">
          <div className="filter-tabs">
            {[
              { label: "All contacts", status: "all" },
              { label: "Active", status: "active" },
              { label: "Unsubscribed", status: "unsubscribed" },
            ].map((t) => (
              <button
                className={`filter-tab ${activeStatus === t.status ? "active" : ""}`}
                key={t.status}
                onClick={() => navigate({ status: t.status, page: "1" })}
              >
                {t.label}
                {activeStatus === t.status && (
                  <span className="filter-count">{data.total}</span>
                )}
              </button>
            ))}
          </div>
          <form
            className="table-tools"
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              navigate({
                search: String(values.get("search") ?? ""),
                status: String(values.get("status") ?? "all"),
                page: "1",
              });
            }}
          >
            <label className="search-field">
              <span className="sr-only">Search contacts</span>
              <Search size={14} />
              <input
                key={params.get("search")}
                name="search"
                placeholder="Search contacts…"
                maxLength={200}
                defaultValue={params.get("search") ?? ""}
              />
            </label>
            <label>
              <span className="sr-only">Status filter</span>
              <select
                key={activeStatus}
                name="status"
                defaultValue={activeStatus}
                onChange={(e) =>
                  navigate({ status: e.target.value, page: "1" })
                }
              >
                <option value="all">All statuses</option>
                {[
                  "active",
                  "unsubscribed",
                  "bounced",
                  "complained",
                  "suppressed",
                ].map((s) => (
                  <option value={s} key={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="submit"
              className="btn-square"
              aria-label="Apply search"
            >
              <ArrowRight size={14} />
            </Button>
          </form>
        </div>
        {data.rows.length ? (
          <>
            <div className="table-viewport">
              <table>
                <thead>
                  <tr>
                    <th>Contact</th>
                    <th>Name</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar email={r.email} name={r.first_name} />
                          <span className="cell-title">{r.email}</span>
                        </div>
                      </td>
                      <td>
                        {[r.first_name, r.last_name]
                          .filter(Boolean)
                          .join(" ") || (
                          <span className="text-zinc-300">—</span>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="icon-button"
                            aria-label={`Edit ${r.email}`}
                            onClick={() => openContact(r)}
                          >
                            <SquarePen size={15} />
                          </button>
                          <button
                            className="icon-button danger"
                            aria-label={`Delete ${r.email}`}
                            onClick={() => {
                              setError("");
                              setDeleting(r);
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              total={data.total}
              onPage={(page) => navigate({ page: String(page) })}
            />
          </>
        ) : (
          <EmptyState
            icon={
              hasFilters ? (
                <Search size={23} strokeWidth={1.4} />
              ) : (
                <Users size={23} strokeWidth={1.4} />
              )
            }
            title={
              hasFilters
                ? "No contacts found"
                : "Good emails start with good company"
            }
            description={
              hasFilters
                ? "Try another search or choose a different status."
                : "Add your first contact or bring your list with you. A simple CSV is all you need."
            }
          >
            {hasFilters ? (
              <Button onClick={() => router.push("/contacts")}>
                Clear filters
              </Button>
            ) : (
              <>
                <Button
                  onClick={() => {
                    setError("");
                    setModal("import");
                  }}
                >
                  <Upload size={14} />
                  Import CSV
                </Button>
                <Button variant="primary" onClick={() => openContact()}>
                  <Plus size={14} />
                  Add contact
                </Button>
              </>
            )}
          </EmptyState>
        )}
      </section>
      <p className="flex items-center gap-2 px-1 text-[10px] text-zinc-400">
        <Check size={12} />
        Unsubscribed and bounced addresses are automatically excluded from
        future sends.
      </p>
      <Modal
        open={modal === "contact"}
        onClose={() => {
          if (!busy) setModal(null);
        }}
        title={edit ? "Edit contact" : "Add a contact"}
        description={
          edit
            ? "Keep their details up to date."
            : "A new person to write to. Make sure they’ve agreed to hear from you."
        }
      >
        <form onSubmit={save} key={edit?.id ?? "new"}>
          <div className="dialog-body form-stack">
            {error && <Notice error>{error}</Notice>}
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                defaultValue={edit?.email}
                placeholder="name@example.com"
                spellCheck={false}
              />
            </label>
            <div className="grid grid-cols-2 gap-4">
              <label>
                First name{" "}
                <span className="text-zinc-400 font-normal">(optional)</span>
                <input
                  name="first_name"
                  maxLength={100}
                  defaultValue={edit?.first_name ?? ""}
                  placeholder="Alex"
                />
              </label>
              <label>
                Last name{" "}
                <span className="text-zinc-400 font-normal">(optional)</span>
                <input
                  name="last_name"
                  maxLength={100}
                  defaultValue={edit?.last_name ?? ""}
                  placeholder="Morgan"
                />
              </label>
            </div>
            {!edit && (
              <label className="checkbox-field">
                <input type="checkbox" required />
                <span>This person agreed to receive my emails.</span>
              </label>
            )}
            {edit && (
              <p className="field-help">
                Email addresses with send history or suppression cannot be
                changed. You can still update their name.
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <Button
              type="button"
              disabled={busy}
              onClick={() => setModal(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              {edit ? "Save changes" : "Add contact"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={modal === "import"}
        onClose={() => {
          if (!busy) setModal(null);
        }}
        title={preview ? "Review your import" : "Import your contacts"}
        description={
          preview
            ? "Check the results before adding anyone to your list."
            : "Upload a CSV. You’ll review everything before we add your contacts."
        }
        wide
      >
        <div className="dialog-body space-y-5">
          {error && <Notice error>{error}</Notice>}
          {!preview ? (
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                aria-label="Choose CSV file"
                onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                className={`dropzone w-full ${dragging ? "dragging" : ""}`}
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  chooseFile(e.dataTransfer.files[0] ?? null);
                }}
              >
                <FileSpreadsheet size={28} strokeWidth={1.3} />
                <strong>
                  {file ? (
                    file.name
                  ) : (
                    <>
                      <span className="underline underline-offset-4">
                        Click to upload
                      </span>{" "}
                      or drop a CSV here
                    </>
                  )}
                </strong>
                <p>
                  {file
                    ? `${(file.size / 1024).toFixed(1)} KiB · Click to choose a different file`
                    : "CSV only · Up to 1 MiB · 5,000 rows"}
                </p>
              </button>
              <div className="rounded-lg border border-zinc-200 p-4">
                <p className="text-[11px] font-medium text-zinc-600">
                  A small file, a simple format
                </p>
                <p className="field-help">
                  Use an email column. First and last names are optional; common
                  header names work and extra columns are skipped.
                </p>
                <code className="mt-3 block rounded-md bg-zinc-50 p-2.5 text-[10px] leading-6 text-zinc-500">
                  email,first_name,last_name
                  <br />
                  alex@example.com,Alex,Morgan
                </code>
              </div>
            </>
          ) : (
            <>
              {(preview.ignoredColumns?.length > 0 ||
                preview.warnings?.length > 0) && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2">
                  {preview.ignoredColumns?.length > 0 && (
                    <p className="flex items-start gap-2 text-[11px] leading-6 text-zinc-500">
                      <Info size={14} className="mt-1 shrink-0" />
                      <span>
                        <strong className="font-medium text-zinc-600">
                          Ignored:
                        </strong>{" "}
                        {preview.ignoredColumns.join(", ")}
                      </span>
                    </p>
                  )}
                  {preview.warnings?.map((warning, i) => (
                    <p
                      key={i}
                      className="flex items-start gap-2 text-[11px] leading-6 text-zinc-500"
                    >
                      <AlertCircle size={14} className="mt-1 shrink-0" />
                      <span>{warning}</span>
                    </p>
                  ))}
                </div>
              )}
              <div className="import-counts">
                {[
                  { label: "Ready to add", value: preview.valid, icon: Check },
                  { label: "Duplicates", value: preview.duplicate, icon: Copy },
                  {
                    label: "Invalid rows",
                    value: preview.invalid,
                    icon: AlertCircle,
                  },
                ].map((m) => (
                  <div key={m.label}>
                    <m.icon size={14} className="mx-auto mb-2 text-zinc-400" />
                    <strong>{m.value}</strong>
                    <span>{m.label}</span>
                  </div>
                ))}
              </div>
              {preview.sample.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-zinc-200">
                  <table>
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>First name</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.sample.map((r) => (
                        <tr key={r.email}>
                          <td>{r.email}</td>
                          <td>{r.first_name || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="border-t border-zinc-100 px-4 py-2 text-[10px] text-zinc-400">
                    Showing up to 5 contacts from your file.
                  </p>
                </div>
              )}
              {preview.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1 rounded-lg border border-zinc-200 p-3">
                  {preview.errors.map((r) => (
                    <p
                      key={r.row}
                      className="text-[10px] leading-5 text-zinc-500"
                    >
                      Record {r.row}: {r.error}
                    </p>
                  ))}
                </div>
              )}
              <p className="field-help">
                Existing and suppressed addresses are skipped. Your original
                contacts will stay as they are.
              </p>
            </>
          )}
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (!e.target.checked) setPreview(null);
              }}
            />
            <span>I confirm these contacts agreed to receive my emails.</span>
          </label>
        </div>
        <div className="dialog-footer">
          <Button
            disabled={busy}
            onClick={() => (preview ? setPreview(null) : setModal(null))}
          >
            {preview ? "Back" : "Cancel"}
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!file || !consent || (!!preview && preview.valid === 0)}
            onClick={() => upload(!preview)}
          >
            {preview ? `Import ${preview.valid} contacts` : "Preview import"}
            <ArrowRight size={13} />
          </Button>
        </div>
      </Modal>
      <Modal
        open={!!deleting}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        title="Delete this contact?"
        description="They’ll be removed from your list. Their suppression and message history will be retained."
      >
        <div className="dialog-body space-y-3">
          {error && <Notice error>{error}</Notice>}
          {deleting && (
            <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-4">
              <Avatar email={deleting.email} name={deleting.first_name} />
              <div>
                <p className="cell-title">{deleting.email}</p>
                <StatusBadge status={deleting.status} />
              </div>
            </div>
          )}
        </div>
        <div className="dialog-footer">
          <Button disabled={busy} onClick={() => setDeleting(null)}>
            Keep contact
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() =>
              work(async () => {
                if (!deleting) return;
                await api(`/api/contacts/${deleting.id}`, { method: "DELETE" });
                setDeleting(null);
                setNotice("Contact removed from your list.");
              })
            }
          >
            Delete contact
          </Button>
        </div>
      </Modal>
    </div>
  );
}
