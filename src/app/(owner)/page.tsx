import Link from "next/link";
import {
  Users,
  UserMinus,
  ShieldX,
  MessageSquareWarning,
  Send,
  Plus,
  ArrowUpRight,
  ArrowRight,
  Mail,
  Clock3,
} from "lucide-react";
import { requirePageSession } from "@/lib/auth/server";
import { dashboard } from "@/lib/campaigns/stats";
import { ProcessNow } from "@/components/process-now";
import { PageHeading, StatusBadge, EmptyState } from "@/components/ui";
export default async function HomePage() {
  await requirePageSession();
  const d = await dashboard();
  const metrics = [
    {
      label: "Active contacts",
      value: d.contacts.active ?? 0,
      caption: "Ready to receive your emails",
      icon: Users,
      href: "/contacts?status=active",
    },
    {
      label: "Unsubscribed",
      value: d.contacts.unsubscribed ?? 0,
      caption: "Opted out of future emails",
      icon: UserMinus,
      href: "/contacts?status=unsubscribed",
    },
    {
      label: "Bounced",
      value: d.contacts.bounced ?? 0,
      caption: "Automatically suppressed",
      icon: ShieldX,
      href: "/contacts?status=bounced",
    },
    {
      label: "Complained",
      value: d.contacts.complained ?? 0,
      caption: "Excluded from your next send",
      icon: MessageSquareWarning,
      href: "/contacts?status=complained",
    },
    {
      label: "Campaigns sent",
      value: d.campaignsSent,
      caption: "Completed email campaigns",
      icon: Send,
      href: "/sent",
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeading
        title="Overview"
        description="A little clarity on your contacts and every email you send."
        actions={
          <Link href="/compose" className="btn btn-primary">
            <Plus size={15} />
            Create email
          </Link>
        }
      />
      <section className="surface metric-strip" aria-label="Workspace totals">
        {metrics.map((m) => (
          <Link
            className="metric-cell transition-colors hover:bg-zinc-50/70"
            href={m.href}
            key={m.label}
          >
            <div className="metric-label">
              <span>{m.label}</span>
              <m.icon size={14} strokeWidth={1.6} />
            </div>
            <p className="metric-value">{m.value.toLocaleString("en-US")}</p>
            <p className="metric-caption">{m.caption}</p>
          </Link>
        ))}
      </section>
      <section className="surface quota-card">
        <span className="quota-icon">
          <Clock3 size={18} strokeWidth={1.6} />
        </span>
        <div className="quota-content">
          <div className="quota-top">
            <strong>Today’s sending allowance</strong>
            <span>
              {d.allowance.sent}{" "}
              <span className="text-zinc-400">/ {d.allowance.cap} sent</span>
            </span>
          </div>
          <progress
            className="app-progress"
            aria-label="Daily sending allowance used"
            value={d.allowance.sent}
            max={d.allowance.cap}
          />
          <p className="quota-note">
            {d.allowance.remaining} emails available
            {d.allowance.inflight
              ? ` · ${d.allowance.inflight} being sent`
              : ""}{" "}
            · Resets at midnight UTC
          </p>
        </div>
        <div className="quota-action">
          <ProcessNow />
        </div>
      </section>
      <section className="surface overflow-hidden">
        <div className="surface-heading">
          <div>
            <h2>Recent campaigns</h2>
            <p className="section-subtitle">The latest from your outbox.</p>
          </div>
          <Link className="section-link" href="/sent">
            View all
            <ArrowUpRight size={14} />
          </Link>
        </div>
        {d.latest.length ? (
          <div className="table-viewport">
            <table>
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Pending</th>
                  <th>Sent</th>
                  <th>Delivered</th>
                  <th>Bounced</th>
                  <th>Failed</th>
                  <th className="sr-only">Open</th>
                </tr>
              </thead>
              <tbody>
                {d.latest.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="campaign-symbol">
                          <Mail size={16} strokeWidth={1.5} />
                        </span>
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="cell-title hover:underline"
                        >
                          {c.name}
                        </Link>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    {(
                      [
                        "total",
                        "pending",
                        "sent",
                        "delivered",
                        "bounced",
                        "failed",
                      ] as const
                    ).map((k) => (
                      <td className="number" key={k}>
                        {c.stats[k].toLocaleString("en-US")}
                      </td>
                    ))}
                    <td>
                      <Link
                        href={`/campaigns/${c.id}`}
                        className="icon-button"
                        aria-label={`Open ${c.name}`}
                      >
                        <ArrowUpRight size={15} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<Mail size={22} strokeWidth={1.4} />}
            title="Your next email starts here"
            description="Bring in your contacts, put your thoughts into words, and send something worth opening."
          >
            <Link className="btn btn-secondary" href="/contacts">
              <Users size={14} />
              Add contacts
            </Link>
            <Link className="btn btn-primary" href="/compose">
              Create an email
              <ArrowRight size={14} />
            </Link>
          </EmptyState>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <Link
          href="/contacts"
          className="surface flex items-center gap-4 px-6 py-5 transition-colors hover:bg-white"
        >
          <Users size={19} className="text-zinc-400" strokeWidth={1.5} />
          <div className="flex-1">
            <h2 className="text-[12px]!">A list that stays up to date</h2>
            <p className="section-subtitle">
              Add contacts or import a CSV in a few steps.
            </p>
          </div>
          <ArrowRight size={15} className="text-zinc-400" />
        </Link>
        <Link
          href="/drafts"
          className="surface flex items-center gap-4 px-6 py-5 transition-colors hover:bg-white"
        >
          <Mail size={19} className="text-zinc-400" strokeWidth={1.5} />
          <div className="flex-1">
            <h2 className="text-[12px]!">Pick up where you left off</h2>
            <p className="section-subtitle">
              Your saved drafts are ready when you are.
            </p>
          </div>
          <ArrowRight size={15} className="text-zinc-400" />
        </Link>
      </div>
    </div>
  );
}
