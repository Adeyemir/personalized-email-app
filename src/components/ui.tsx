import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock3,
  Loader2,
  XCircle,
  Ban,
  Mail,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
export function Button({
  variant = "secondary",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  loading?: boolean;
}) {
  return (
    <button
      className={`btn btn-${variant} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <Loader2 className="animate-spin" size={15} aria-hidden="true" />
      )}
      {children}
    </button>
  );
}
export function PageHeading({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
export function StatusBadge({ status }: { status: string }) {
  const label =
    status === "queued"
      ? "Pending"
      : status.charAt(0).toUpperCase() + status.slice(1);
  const Icon = ["active", "delivered", "sent"].includes(status)
    ? CheckCircle2
    : ["bounced", "failed"].includes(status)
      ? XCircle
      : ["suppressed", "unsubscribed", "complained"].includes(status)
        ? Ban
        : status === "sending"
          ? Loader2
          : status === "draft"
            ? Mail
            : Clock3;
  return (
    <span className={`status-badge status-${status}`}>
      <Icon
        size={12}
        strokeWidth={1.8}
        className={status === "sending" ? "animate-spin" : ""}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={error ? "notice notice-error" : "notice"}
      role={error ? "alert" : "status"}
    >
      {error ? (
        <AlertCircle size={16} aria-hidden="true" />
      ) : (
        <Check size={16} aria-hidden="true" />
      )}
      <span>{children}</span>
    </div>
  );
}
export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {children}
        </div>
      )}
    </div>
  );
}
export function Avatar({
  name,
  email,
}: {
  name?: string | null;
  email: string;
}) {
  return (
    <span className="contact-avatar" aria-hidden="true">
      {(name?.trim() || email).slice(0, 2).toUpperCase()}
    </span>
  );
}
export function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const first = total ? (page - 1) * 25 + 1 : 0;
  return (
    <div className="table-pagination">
      <span>
        {first.toLocaleString()}–{Math.min(page * 25, total).toLocaleString()}{" "}
        of {total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        <span className="mr-2 hidden sm:inline">
          Page {page} of {Math.max(1, Math.ceil(total / 25))}
        </span>
        <Button
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="btn-square"
        >
          <ChevronLeft size={15} />
        </Button>
        <Button
          aria-label="Next page"
          disabled={page * 25 >= total}
          onClick={() => onPage(page + 1)}
          className="btn-square"
        >
          <ChevronRight size={15} />
        </Button>
      </div>
    </div>
  );
}
