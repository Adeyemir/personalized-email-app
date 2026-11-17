"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, X } from "lucide-react";
import { api } from "./client-api";
import { Button, Notice } from "./ui";
export function ProcessNow() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  return (
    <div className="process-control">
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setNotice("");
          setError(false);
          try {
            const r = await api<Record<string, number>>(
              "/api/queue/process-now",
              { method: "POST" },
            );
            setNotice(
              r.claimed
                ? `${r.sent} sent · ${r.failed} failed · ${r.retry} waiting to retry · ${r.suppressed} suppressed`
                : "No messages are ready to send right now.",
            );
            router.refresh();
          } catch (e) {
            setError(true);
            setNotice((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {!busy && <Play size={13} strokeWidth={1.7} />}{" "}
        {busy ? "Processing…" : "Process now"}
      </Button>
      {notice && (
        <div className="process-feedback">
          <Notice error={error}>
            <div className="flex items-start gap-3">
              <span>{notice}</span>
              <button
                className="icon-button -mr-2 -mt-1"
                aria-label="Dismiss processing result"
                onClick={() => setNotice("")}
              >
                <X size={14} />
              </button>
            </div>
          </Notice>
        </div>
      )}
    </div>
  );
}
