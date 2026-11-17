"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Braces,
  Monitor,
  Smartphone,
  Send,
  Save,
  FlaskConical,
  ArrowLeft,
  Check,
  Mail,
  Clock3,
  ImagePlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { api } from "./client-api";
import { renderEmail } from "@/lib/email/render";
import { Button, PageHeading, StatusBadge, Notice } from "./ui";
import { Modal } from "./modal";
import { RecipientPicker } from "./recipient-picker";
import type { RecipientSelection } from "@/lib/campaigns/recipients";
import {
  emailDesign,
  plainDesign,
  referencedImages,
  type EmailDesign,
} from "@/lib/email/design";
import { EmailImages, useImagePreviews } from "./email-images";
import { EmailStyle } from "./email-style";
import { EmailBodyEditor } from "./email-body-editor";
import {
  legacyDocument,
  documentText,
  type EmailDocument,
} from "@/lib/email/document";
type Draft = {
  id: string;
  name: string;
  subject: string;
  body: string;
  version: number;
  recipientSelection: RecipientSelection;
  design: EmailDesign;
  document?: EmailDocument | null;
};
export function Compose({
  initial,
  postal,
  sender,
  brandName,
}: {
  initial?: Draft;
  postal: string;
  sender?: { name: string; email: string };
  brandName: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [name, setName] = useState(initial?.name ?? "");
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [document, setDocument] = useState<EmailDocument>(
    () => initial?.document ?? legacyDocument(initial?.body ?? ""),
  );
  const [body, setBody] = useState(() => documentText(document));
  const [bodyError, setBodyError] = useState("");
  const [design, setDesign] = useState(initial?.design ?? plainDesign);
  const [imagePurpose, setImagePurpose] = useState<"body" | "logo" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recipientMode, setRecipientMode] = useState<"all" | "selected">(
    initial?.recipientSelection.mode ?? "all",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initial?.recipientSelection.mode === "selected"
      ? initial.recipientSelection.contactIds
      : [],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const selection: RecipientSelection =
    recipientMode === "all"
      ? { mode: "all" }
      : { mode: "selected", contactIds: selectedIds };
  const [summary, setSummary] = useState<{
    count: number;
    cap: number;
    remaining: number;
    version: number;
    mode: "all" | "selected";
    unavailable: number;
    confirmation: string;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [sample, setSample] = useState("Alex");
  const previewImages = useImagePreviews(
    referencedImages(body, design).sort().join(","),
  );
  const rendered = renderEmail(
    { subject, body, design, document },
    sample,
    postal,
    undefined,
    { brandName, images: previewImages.images },
  );
  const saved =
    !!draft &&
    draft.name === name &&
    draft.subject === subject &&
    draft.body === body &&
    JSON.stringify(draft.document) === JSON.stringify(document) &&
    JSON.stringify(draft.design) === JSON.stringify(design) &&
    JSON.stringify(draft.recipientSelection) === JSON.stringify(selection);
  async function save() {
    if (bodyError) throw new Error(bodyError);
    if (!name.trim() || !subject.trim() || !body.trim())
      throw new Error("Add a campaign name, subject, and message first.");
    if (recipientMode === "selected" && !selectedIds.length)
      throw new Error(
        "Choose at least one recipient, or select all active contacts.",
      );
    const checked = emailDesign.safeParse(design);
    if (!checked.success) throw new Error(checked.error.issues[0].message);
    const values = {
      name,
      subject,
      body,
      document,
      recipientSelection: selection,
      design: checked.data,
    };
    if (draft) {
      const r = await api<{ version: number }>(`/api/campaigns/${draft.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...values, version: draft.version }),
      });
      const updated = { ...values, id: draft.id, version: r.version };
      setDraft(updated);
      return updated;
    }
    const r = await api<{ id: string }>("/api/campaigns", {
      method: "POST",
      body: JSON.stringify(values),
    });
    const updated = { ...values, id: r.id, version: 1 };
    setDraft(updated);
    return updated;
  }
  async function work(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void work(async () => {
      await save();
      setNotice("Draft saved.");
    });
  }
  return (
    <div className="space-y-5">
      <PageHeading
        title={initial ? "Edit your email" : "Compose an email"}
        description="A few good words can go a long way."
        eyebrow={
          <Link
            className="inline-flex items-center gap-1.5 hover:text-zinc-700"
            href="/drafts"
          >
            <ArrowLeft size={12} />
            Back to drafts
          </Link>
        }
        actions={<StatusBadge status="draft" />}
      />
      {error && !confirmOpen && <Notice error>{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {bodyError && <Notice error>{bodyError}</Notice>}
      <form onSubmit={submit}>
        <div className="compose-layout">
          <section className="surface compose-editor">
            <div className="editor-metadata">
              <label htmlFor="campaign-name">
                Campaign name <span>Only you can see this</span>
              </label>
              <input
                id="campaign-name"
                required
                maxLength={150}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. A note for November"
                autoComplete="off"
              />
            </div>
            <div className="editor-envelope">
              {sender && (
                <div>
                  <span className="envelope-label">From</span>
                  <span className="text-zinc-600">
                    {sender.name}
                    <span className="ml-2 text-zinc-400">
                      &lt;{sender.email}&gt;
                    </span>
                  </span>
                </div>
              )}
              <div>
                <span className="envelope-label">To</span>
                <fieldset className="recipient-target" disabled={busy}>
                  <legend className="sr-only">Campaign recipients</legend>
                  <div className="recipient-modes">
                    <label>
                      <input
                        type="radio"
                        name="recipient-mode"
                        checked={recipientMode === "all"}
                        onChange={() => setRecipientMode("all")}
                      />
                      All active contacts
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="recipient-mode"
                        checked={recipientMode === "selected"}
                        onChange={() => setRecipientMode("selected")}
                      />
                      Selected contacts
                    </label>
                  </div>
                  {recipientMode === "selected" && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs text-zinc-500" role="status">
                        {selectedIds.length.toLocaleString()} selected
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setPickerOpen(true)}
                      >
                        Choose contacts
                      </Button>
                    </div>
                  )}
                </fieldset>
              </div>
            </div>
            <div className="editor-subject">
              <label htmlFor="email-subject" className="envelope-label">
                Subject
              </label>
              <input
                id="email-subject"
                required
                maxLength={200}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Give your email a good introduction"
                autoComplete="off"
              />
            </div>
            <EmailBodyEditor
              initial={document}
              disabled={busy}
              onChange={(next, text) => {
                setDocument(next);
                setBody(text);
              }}
              onValidityChange={setBodyError}
              onImage={() => setImagePurpose("body")}
            />
            <div className="editor-bottom">
              <span>
                <Braces size={12} />
                <code>{"{{first_name}}"}</code> falls back to “there”
              </span>
              <span>{body.length.toLocaleString()} characters</span>
            </div>
            {!!design.images?.length && (
              <div className="space-y-2 border-t border-zinc-100 px-5 py-4">
                <p className="text-xs font-medium text-zinc-600">
                  Images · {design.images.length} of 3
                </p>
                {design.images.map((entry, index) => (
                  <div
                    key={`${entry.assetId}-${index}`}
                    className="flex items-center gap-3 rounded-md bg-zinc-50 px-3 py-2"
                  >
                    <ImagePlus size={15} className="shrink-0 text-zinc-400" />
                    <span className="min-w-0 flex-1 truncate text-xs text-zinc-600">
                      {entry.alt}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="btn-square"
                      aria-label={`Remove ${entry.alt} from this email`}
                      disabled={busy}
                      onClick={() =>
                        setDesign((current) => ({
                          ...current,
                          images: current.images?.filter(
                            (_, at) => at !== index,
                          ),
                        }))
                      }
                    >
                      <X size={14} />
                    </Button>
                  </div>
                ))}
                <p className="text-[11px] text-zinc-400">
                  Images appear below your message. Remove one here to keep it
                  out of this email; it stays in your library.
                </p>
              </div>
            )}
            <EmailStyle
              design={design}
              onChange={setDesign}
              onChooseLogo={() => setImagePurpose("logo")}
              disabled={busy}
            />
          </section>
          <section className="compose-preview">
            {previewImages.error && (
              <Notice error>{previewImages.error}</Notice>
            )}
            <div className="preview-heading">
              <div className="flex items-center gap-2">
                <Mail size={14} strokeWidth={1.7} />
                <h2>Live preview</h2>
              </div>
              <div
                className="preview-switch"
                role="group"
                aria-label="Preview size"
              >
                <button
                  type="button"
                  aria-label="Desktop preview"
                  aria-pressed={viewport === "desktop"}
                  className={viewport === "desktop" ? "selected" : ""}
                  onClick={() => setViewport("desktop")}
                >
                  <Monitor size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Mobile preview"
                  aria-pressed={viewport === "mobile"}
                  className={viewport === "mobile" ? "selected" : ""}
                  onClick={() => setViewport("mobile")}
                >
                  <Smartphone size={14} />
                </button>
              </div>
            </div>
            <div className="preview-recipient">
              <label htmlFor="sample-contact">Sample contact</label>
              <select
                id="sample-contact"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
              >
                <option value="Alex">Alex · with first name</option>
                <option value="">No first name · fallback</option>
              </select>
            </div>
            <div
              className={`preview-paper ${viewport === "mobile" ? "preview-mobile" : ""}`}
            >
              <div className="preview-subject">
                {rendered.subject || (
                  <span className="text-zinc-300">Your subject line</span>
                )}
              </div>
              {body.trim() ? (
                <iframe
                  title="Email preview"
                  sandbox=""
                  srcDoc={rendered.html}
                />
              ) : (
                <div className="preview-empty">
                  <Mail size={25} strokeWidth={1} />
                  <p>Your words, as they’ll see them.</p>
                  <span>Start writing to bring your email to life.</span>
                </div>
              )}
            </div>
            <p className="preview-caption">
              A quick look before it leaves your outbox.
            </p>
          </section>
        </div>
        <div className="compose-actions">
          <span className="save-indicator">
            {saved ? (
              <>
                <Check size={13} />
                All changes saved
              </>
            ) : (
              <>
                <span className="unsaved-dot" />
                {draft ? "Unsaved changes" : "Not saved yet"}
              </>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={busy || !!bodyError}>
              <Save size={14} />
              Save draft
            </Button>
            <Button
              type="button"
              disabled={busy || !!bodyError}
              onClick={() =>
                work(async () => {
                  const d = await save();
                  await api(`/api/campaigns/${d.id}/test`, { method: "POST" });
                  setNotice("Test email sent to your admin address.");
                })
              }
            >
              <FlaskConical size={14} />
              Send test
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={busy}
              disabled={
                !!bodyError ||
                (recipientMode === "selected" && !selectedIds.length)
              }
              onClick={() =>
                work(async () => {
                  const d = await save();
                  const s = await api<{
                    count: number;
                    cap: number;
                    remaining: number;
                    version: number;
                    mode: "all" | "selected";
                    unavailable: number;
                    confirmation: string;
                  }>(`/api/campaigns/${d.id}/send-summary`);
                  setSummary(s);
                  setConfirmOpen(true);
                })
              }
            >
              {!busy && <Send size={14} />}
              {recipientMode === "all"
                ? "Send to all active contacts"
                : `Send to ${selectedIds.length.toLocaleString()} selected contacts`}
            </Button>
          </div>
        </div>
      </form>
      {imagePurpose && (
        <EmailImages
          purpose={imagePurpose}
          onClose={() => setImagePurpose(null)}
          onChoose={(id, alt) => {
            if (imagePurpose === "logo")
              setDesign((current) => ({ ...current, logoAssetId: id }));
            else {
              if ((design.images?.length ?? 0) >= 3) {
                setError("Use at most three images in an email, plus a logo.");
                setImagePurpose(null);
                return;
              }
              setDesign((current) => ({
                ...current,
                images: [...(current.images ?? []), { assetId: id, alt }],
              }));
            }
            setImagePurpose(null);
          }}
        />
      )}
      {pickerOpen && (
        <RecipientPicker
          selectedIds={selectedIds}
          onChange={setSelectedIds}
          onClose={() => setPickerOpen(false)}
        />
      )}
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!busy) setConfirmOpen(false);
        }}
        title="Ready to send your email?"
        description="One last look at who will receive it."
      >
        <div className="dialog-body space-y-5">
          {error && <Notice error>{error}</Notice>}
          <div className="send-confirm-count">
            <span className="quota-icon mx-auto">
              <UsersIcon />
            </span>
            <strong>{summary?.count.toLocaleString() ?? 0}</strong>
            <p>
              {summary?.mode === "selected" ? "selected active" : "active"}{" "}
              {summary?.count === 1 ? "contact" : "contacts"}
            </p>
          </div>
          {!!summary?.unavailable && (
            <Notice>
              {summary.unavailable} selected{" "}
              {summary.unavailable === 1 ? "contact is" : "contacts are"} no
              longer eligible and will not receive this email.
            </Notice>
          )}
          <div className="import-counts send-limit-counts">
            <div>
              <span>Daily cap</span>
              <strong>{summary?.cap}</strong>
            </div>
            <div>
              <span>Available today</span>
              <strong>{summary?.remaining}</strong>
            </div>
          </div>
          <p className="flex gap-2 text-[11px] leading-6 text-zinc-500">
            <Clock3 size={15} className="mt-1 shrink-0" />
            Emails are sent in controlled batches. Anything beyond your daily
            allowance waits for the next UTC day.
          </p>
        </div>
        <div className="dialog-footer">
          <Button disabled={busy} onClick={() => setConfirmOpen(false)}>
            Keep editing
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!summary?.count}
            onClick={() =>
              work(async () => {
                if (!draft || !summary) return;
                await api(`/api/campaigns/${draft.id}/send`, {
                  method: "POST",
                  body: JSON.stringify({
                    count: summary.count,
                    version: summary.version,
                    confirmed: true,
                    confirmation: summary.confirmation,
                  }),
                });
                setConfirmOpen(false);
                router.push(`/campaigns/${draft.id}`);
              })
            }
          >
            <Send size={14} />
            Confirm and queue
          </Button>
        </div>
      </Modal>
    </div>
  );
}
function UsersIcon() {
  return <Mail size={18} strokeWidth={1.5} />;
}
