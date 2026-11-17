"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Plus,
  Mail,
  FileText,
  ArrowUpRight,
  Trash2,
  SquarePen,
} from "lucide-react";
import { api } from "./client-api";
import {
  PageHeading,
  StatusBadge,
  EmptyState,
  Button,
  Notice,
  Pagination,
} from "./ui";
import { Modal } from "./modal";
type Row = {
  id: string;
  name: string;
  subject: string;
  status: string;
  created_at: string;
  recipients?: number;
  delivered?: number;
};
export function CampaignList({
  rows,
  total,
  page,
  drafts,
}: {
  rows: Row[];
  total: number;
  page: number;
  drafts: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-5">
      <PageHeading
        title={drafts ? "Drafts" : "Sent emails"}
        description={
          drafts
            ? "Good emails take a little thought. Pick up a draft whenever you’re ready."
            : "Every campaign, from the first send to its last delivery."
        }
        actions={
          <Link href="/compose" className="btn btn-primary">
            <Plus size={15} />
            Create email
          </Link>
        }
      />
      {error && !deleting && <Notice error>{error}</Notice>}
      <section className="surface overflow-hidden">
        <div className="surface-heading">
          <div className="filter-tabs">
            <Link
              href="/drafts"
              className={`filter-tab ${drafts ? "active" : ""}`}
            >
              <FileText size={13} />
              Drafts{drafts && <span className="filter-count">{total}</span>}
            </Link>
            <Link
              href="/sent"
              className={`filter-tab ${!drafts ? "active" : ""}`}
            >
              <Mail size={13} />
              Sent & sending
              {!drafts && <span className="filter-count">{total}</span>}
            </Link>
          </div>
          <span className="hidden text-[10px] text-zinc-400 sm:inline">
            {total} {drafts ? "saved drafts" : "campaigns"}
          </span>
        </div>
        {rows.length ? (
          <>
            <div className="table-viewport">
              <table>
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Status</th>
                    <th>Created · UTC</th>
                    {!drafts && <th>Delivery</th>}
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className="campaign-symbol">
                            {drafts ? (
                              <FileText size={16} strokeWidth={1.5} />
                            ) : (
                              <Mail size={16} strokeWidth={1.5} />
                            )}
                          </span>
                          <div>
                            <Link
                              className="cell-title hover:underline"
                              href={`/campaigns/${r.id}${drafts ? "/edit" : ""}`}
                            >
                              {r.name}
                            </Link>
                            <p className="cell-description max-w-72 truncate">
                              {r.subject}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="whitespace-nowrap">
                        {new Date(r.created_at).toISOString().slice(0, 10)}
                      </td>
                      {!drafts && (
                        <td>
                          <span className="text-zinc-600">
                            {r.delivered ?? 0}
                          </span>
                          <span className="text-zinc-400">
                            {" "}
                            / {r.recipients ?? 0} delivered
                          </span>
                          <progress
                            className="app-progress mt-2 max-w-32"
                            aria-label={`Delivered for ${r.name}`}
                            value={r.delivered ?? 0}
                            max={r.recipients || 1}
                          />
                        </td>
                      )}
                      <td>
                        <div className="row-actions">
                          <Link
                            className="icon-button"
                            aria-label={`${drafts ? "Edit" : "Open"} ${r.name}`}
                            href={`/campaigns/${r.id}${drafts ? "/edit" : ""}`}
                          >
                            {drafts ? (
                              <SquarePen size={15} />
                            ) : (
                              <ArrowUpRight size={15} />
                            )}
                          </Link>
                          {drafts && (
                            <button
                              className="icon-button danger"
                              aria-label={`Delete ${r.name}`}
                              onClick={() => {
                                setError("");
                                setDeleting(r);
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              total={total}
              onPage={(n) => router.push(`?page=${n}`)}
            />
          </>
        ) : (
          <EmptyState
            icon={
              drafts ? (
                <FileText size={22} strokeWidth={1.4} />
              ) : (
                <Mail size={22} strokeWidth={1.4} />
              )
            }
            title={
              drafts ? "Room for your next idea" : "Your outbox is waiting"
            }
            description={
              drafts
                ? "Start an email and save it here. Come back to it when the words feel right."
                : "Once you send a campaign, its progress and delivery details will appear here."
            }
          >
            <Link className="btn btn-primary" href="/compose">
              <Plus size={14} />
              Create an email
            </Link>
          </EmptyState>
        )}
      </section>
      <Modal
        open={!!deleting}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        title="Delete this draft?"
        description="This draft will be permanently removed."
      >
        <div className="dialog-body">
          {error && <Notice error>{error}</Notice>}
          <div className="mt-3 flex items-center gap-3 rounded-lg border border-zinc-200 p-4">
            <FileText size={18} className="text-zinc-400" />
            <div>
              <strong className="cell-title">{deleting?.name}</strong>
              <p className="cell-description">{deleting?.subject}</p>
            </div>
          </div>
        </div>
        <div className="dialog-footer">
          <Button disabled={busy} onClick={() => setDeleting(null)}>
            Keep draft
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (!deleting) return;
              setBusy(true);
              try {
                await api(`/api/campaigns/${deleting.id}`, {
                  method: "DELETE",
                });
                setDeleting(null);
                router.refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Delete draft
          </Button>
        </div>
      </Modal>
    </div>
  );
}
