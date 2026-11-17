"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Pause,
  Play,
  RefreshCw,
  Search,
  Clock3,
  ArrowRight,
  Mail,
} from "lucide-react";
import { api } from "./client-api";
import type { campaignDetail, recipientList } from "@/lib/campaigns/stats";
import { ProcessNow } from "./process-now";
import {
  PageHeading,
  StatusBadge,
  Button,
  Notice,
  EmptyState,
  Avatar,
  Pagination,
} from "./ui";
type Detail = Awaited<ReturnType<typeof campaignDetail>>;
type Recipients = Awaited<ReturnType<typeof recipientList>>;
export function CampaignDetail({
  initial,
  recipients: initialRows,
}: {
  initial: Detail;
  recipients: Recipients;
}) {
  const [detail, setDetail] = useState(initial);
  const [rows, setRows] = useState(initialRows);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const params = new URLSearchParams({
        status,
        search: query,
        page: String(page),
      });
      const [d, r] = await Promise.all([
        api<Detail>(`/api/campaigns/${initial.campaign.id}`, { signal }),
        api<Recipients>(
          `/api/campaigns/${initial.campaign.id}/messages?${params}`,
          { signal },
        ),
      ]);
      setDetail(d);
      setRows(r);
    },
    [initial.campaign.id, page, query, status],
  );
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function tick() {
      try {
        if (!document.hidden) await refresh(controller.signal);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
      if (active) timer = setTimeout(tick, 10000);
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [refresh]);
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      await api(
        `/api/campaigns/${detail.campaign.id}/${detail.campaign.status === "paused" ? "resume" : "pause"}`,
        { method: "POST" },
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const { campaign, stats, allowance } = detail;
  const completed = stats.total - stats.pending;
  const progress = stats.total
    ? Math.round((100 * completed) / stats.total)
    : 0;
  return (
    <div className="space-y-6">
      <PageHeading
        title={campaign.name}
        description={campaign.subject}
        eyebrow={
          <Link
            className="inline-flex items-center gap-1.5 hover:text-zinc-700"
            href="/sent"
          >
            <ArrowLeft size={12} />
            All campaigns
          </Link>
        }
        actions={
          <>
            <StatusBadge status={campaign.status} />
            {["queued", "sending", "paused"].includes(campaign.status) && (
              <Button loading={busy} onClick={toggle}>
                {campaign.status === "paused" ? (
                  <Play size={13} />
                ) : (
                  <Pause size={13} />
                )}{" "}
                {campaign.status === "paused" ? "Resume" : "Pause"}
              </Button>
            )}
            <Button
              variant="ghost"
              loading={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await refresh();
                  setError("");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              {!refreshing && <RefreshCw size={13} />}Refresh
            </Button>
          </>
        }
      />
      {error && <Notice error>{error}</Notice>}
      {campaign.last_error && <Notice error>{campaign.last_error}</Notice>}
      <section
        className="surface metric-strip campaign-metrics"
        aria-label="Campaign delivery totals"
      >
        {(
          [
            "total",
            "pending",
            "sent",
            "delivered",
            "bounced",
            "failed",
            "unsubscribed",
          ] as const
        ).map((k) => (
          <div className="metric-cell" key={k}>
            <p className="metric-label capitalize">{k}</p>
            <p className="metric-value">{stats[k].toLocaleString()}</p>
          </div>
        ))}
      </section>
      <div className="delivery-overview">
        <section className="surface progress-panel">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2>Send progress</h2>
              <p className="section-subtitle">
                {completed.toLocaleString()} of {stats.total.toLocaleString()}{" "}
                recipients processed
              </p>
            </div>
            <span className="progress-percent">
              {progress}
              <span>%</span>
            </span>
          </div>
          <progress
            className="app-progress mt-5 h-1.5!"
            aria-label="Dispatch progress"
            value={completed}
            max={stats.total || 1}
          />
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            <span className="small-stat">
              <span className="small-stat-dot" />
              {stats.pending} pending
            </span>
            <span className="small-stat">
              <span className="small-stat-dot dark" />
              {stats.delivered} delivered
            </span>
            <span className="small-stat">{stats.complained} complained</span>
            <span className="small-stat">{stats.suppressed} suppressed</span>
          </div>
          <p className="field-help mt-4!">
            Delivery can continue after sending finishes. Unsubscribed is a
            separate count that overlaps delivery status.
          </p>
        </section>
        <section className="surface allowance-panel">
          <div className="flex items-center gap-2 text-zinc-400">
            <Clock3 size={14} />
            <h2 className="text-[12px]! text-zinc-600">Daily allowance</h2>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <strong className="text-[28px] font-medium tracking-tight">
              {allowance.remaining}
            </strong>
            <span className="text-[11px] text-zinc-400">
              of {allowance.cap} available
            </span>
          </div>
          <progress
            className="app-progress my-3"
            aria-label="Daily sending allowance used"
            value={allowance.sent}
            max={allowance.cap}
          />
          <p className="field-help">
            {allowance.sent} sent today · {allowance.inflight} being sent
            <br />
            Resets at 00:00 UTC
          </p>
          <div className="mt-4">
            <ProcessNow />
          </div>
          {allowance.remaining === 0 && stats.pending > 0 && (
            <p className="field-help mt-3!">
              The remaining emails wait for available allowance or the next UTC
              day.
            </p>
          )}
        </section>
      </div>
      <section className="surface overflow-hidden">
        <div className="surface-heading">
          <div>
            <h2>Recipients</h2>
            <p className="section-subtitle">
              A status for every email, all in one place.
            </p>
          </div>
          <span className="hidden items-center gap-1.5 text-[10px] text-zinc-400 sm:flex">
            <RefreshCw size={11} />
            Updates every 10 seconds
          </span>
        </div>
        <form
          className="table-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search);
            setPage(1);
          }}
        >
          <div className="filter-tabs">
            <span className="filter-tab active">
              All recipients<span className="filter-count">{stats.total}</span>
            </span>
          </div>
          <div className="table-tools">
            <label className="search-field">
              <span className="sr-only">Search recipients</span>
              <Search size={14} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find a recipient…"
                maxLength={200}
              />
            </label>
            <label>
              <span className="sr-only">Recipient status</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All statuses</option>
                {[
                  "pending",
                  "sent",
                  "delivered",
                  "bounced",
                  "failed",
                  "complained",
                  "suppressed",
                  "unsubscribed",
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
              aria-label="Apply recipient search"
            >
              <ArrowRight size={14} />
            </Button>
          </div>
        </form>
        {rows.rows.length ? (
          <div className="table-viewport">
            <table>
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar
                          email={r.recipient_email}
                          name={r.recipient_first_name}
                        />
                        <div>
                          <p className="cell-title">{r.recipient_email}</p>
                          {r.recipient_first_name && (
                            <p className="cell-description">
                              {r.recipient_first_name}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={r.status} />
                      {r.unsubscribed_at && (
                        <p className="cell-description mt-1!">Unsubscribed</p>
                      )}
                    </td>
                    <td className="max-w-sm break-words leading-6">
                      {r.error ??
                        (r.delayed_at && r.status === "sent" ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock3 size={12} />
                            Delivery delayed; provider will retry.
                          </span>
                        ) : (
                          <span className="text-zinc-300">—</span>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Search size={22} strokeWidth={1.4} />}
            title="No matching recipients"
            description="Try another email address or choose a different status filter."
          >
            <Button
              onClick={() => {
                setStatus("all");
                setSearch("");
                setQuery("");
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          </EmptyState>
        )}
        <Pagination page={page} total={rows.total} onPage={setPage} />
      </section>
      <p className="flex items-center gap-1.5 text-[10px] text-zinc-400">
        <Mail size={12} />
        {campaign.started_at
          ? `Started ${new Date(campaign.started_at).toISOString().slice(0, 10)} · UTC`
          : "Waiting for the first batch"}
      </p>
    </div>
  );
}
