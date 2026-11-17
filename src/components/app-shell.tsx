"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  FileText,
  Send,
  SquarePen,
  Plus,
  Menu,
  ChevronRight,
  LockKeyhole,
  Clock3,
  UserRound,
} from "lucide-react";
import { LogoutButton } from "./logout-button";
import { Modal } from "./modal";
import { BrandMark } from "./brand-mark";
const navigation = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/compose", label: "Compose", icon: SquarePen },
  { href: "/drafts", label: "Drafts", icon: FileText },
  { href: "/sent", label: "Sent emails", icon: Send },
];
export function AppShell({
  appName,
  dailyCap,
  children,
}: {
  appName: string;
  dailyCap: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobile, setMobile] = useState(false);
  const navPath = pathname.startsWith("/campaigns/")
    ? pathname.endsWith("/edit")
      ? "/drafts"
      : "/sent"
    : pathname;
  const current =
    navigation.find((n) =>
      n.href === "/" ? navPath === "/" : navPath.startsWith(n.href),
    )?.label ?? "Campaign details";
  function nav() {
    return (
      <>
        <div className="brand">
          <BrandMark />
          <div>
            <span className="brand-name">{appName}</span>
            <span className="brand-caption">Email workspace</span>
          </div>
        </div>
        <Link
          href="/compose"
          className="btn btn-primary sidebar-compose"
          onClick={() => setMobile(false)}
        >
          <Plus size={16} />
          New email
        </Link>
        <p className="nav-section-label">Workspace</p>
        <nav aria-label="Main navigation" className="sidebar-nav">
          {navigation.map((n) => {
            const active =
              n.href === "/" ? navPath === "/" : navPath.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={active ? "nav-link active" : "nav-link"}
                onClick={() => setMobile(false)}
              >
                <n.icon size={17} strokeWidth={1.7} />
                <span>{n.label}</span>
                {active && (
                  <ChevronRight
                    className="nav-active-indicator"
                    size={13}
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-limit">
            <Clock3 size={15} />
            <span>
              Daily sending limit
              <strong>{dailyCap.toLocaleString()} emails</strong>
            </span>
          </div>
          <div className="sidebar-owner">
            <span className="owner-avatar" aria-hidden="true">
              <UserRound size={15} strokeWidth={1.7} />
            </span>
            <div>
              <strong>Owner account</strong>
              <span>Private workspace</span>
            </div>
          </div>
          <LogoutButton />
        </div>
      </>
    );
  }
  return (
    <div className="workspace">
      <a href="#workspace-content" className="skip-link">
        Skip to content
      </a>
      <aside className="desktop-sidebar">{nav()}</aside>
      <div className="workspace-body">
        <header className="workspace-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              className="icon-button mobile-menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <span className="hidden max-w-40 truncate font-medium text-zinc-500 sm:block">
              {appName}
            </span>
            <ChevronRight size={13} className="hidden text-zinc-300 sm:block" />
            <span className="truncate font-medium text-zinc-700">
              {current}
            </span>
          </div>
          <span className="private-label">
            <LockKeyhole size={12} />
            Private<span className="hidden sm:inline"> workspace</span>
          </span>
        </header>
        <main id="workspace-content" className="workspace-content">
          {children}
        </main>
        <footer className="workspace-footer">
          <span>{appName}</span>
          <span>Private email workspace</span>
        </footer>
      </div>
      <Modal open={mobile} onClose={() => setMobile(false)} title="Navigation">
        <div className="mobile-sidebar-content">{nav()}</div>
      </Modal>
    </div>
  );
}
