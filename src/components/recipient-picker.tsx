"use client";
import { useEffect, useState } from "react";
import { Loader2, Search, Users } from "lucide-react";
import { MAX_SELECTED_CONTACTS } from "@/lib/campaigns/recipients";
import { api } from "./client-api";
import { Modal } from "./modal";
import { Avatar, Button, EmptyState, Notice, Pagination } from "./ui";

type Contact = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
};
type Choices = { rows: Contact[]; total: number; page: number };

export function RecipientPicker({
  selectedIds,
  onChange,
  onClose,
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Choices>({ rows: [], total: 0, page: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const selected = new Set(selectedIds);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ search, page: String(page) });
        const result = await api<Choices>(
          `/api/contacts/recipients?${params}`,
          {
            signal: controller.signal,
          },
        );
        if (!controller.signal.aborted) setData(result);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, page, reload]);

  function toggle(ids: string[], checked: boolean) {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    if (next.size > MAX_SELECTED_CONTACTS) {
      setError(
        `Choose at most ${MAX_SELECTED_CONTACTS.toLocaleString()} contacts.`,
      );
      return;
    }
    setError("");
    onChange([...next]);
  }
  const allOnPage =
    data.rows.length > 0 && data.rows.every((row) => selected.has(row.id));
  return (
    <Modal
      open
      onClose={onClose}
      title="Choose recipients"
      description="Only active, eligible contacts appear here. Your choices stay selected across searches and pages."
      wide
    >
      <div className="dialog-body space-y-4">
        <label className="search-field w-full!">
          <span className="sr-only">Search contacts by name or email</span>
          <Search size={15} />
          <input
            type="search"
            placeholder="Find a contact by name or email…"
            maxLength={200}
            value={search}
            onChange={(event) => {
              setLoading(true);
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" className="font-medium text-zinc-700">
            {selectedIds.length.toLocaleString()} selected
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={loading || !!error || !data.rows.length}
              onClick={() =>
                toggle(
                  data.rows.map((row) => row.id),
                  !allOnPage,
                )
              }
            >
              {allOnPage ? "Deselect this page" : "Select this page"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={!selectedIds.length}
              onClick={() => onChange([])}
            >
              Clear selection
            </Button>
          </div>
        </div>
        {error && (
          <>
            <Notice error>{error}</Notice>
            <Button
              type="button"
              onClick={() => setReload((value) => value + 1)}
            >
              Retry loading contacts
            </Button>
          </>
        )}
        <div className="recipient-options" aria-busy={loading}>
          {loading ? (
            <div
              className="flex items-center justify-center gap-2 p-8 text-sm text-zinc-500"
              role="status"
            >
              <Loader2 size={16} className="animate-spin" /> Loading contacts…
            </div>
          ) : !error && !data.rows.length ? (
            <EmptyState
              icon={<Users size={22} />}
              title={search ? "No contacts found" : "No active contacts yet"}
              description={
                search
                  ? "Try a different name or email address."
                  : "Add contacts before choosing recipients."
              }
            />
          ) : !error ? (
            data.rows.map((row) => {
              const name = [row.first_name, row.last_name]
                .filter(Boolean)
                .join(" ");
              return (
                <label className="recipient-option" key={row.id}>
                  <input
                    type="checkbox"
                    checked={selected.has(row.id)}
                    onChange={(event) => toggle([row.id], event.target.checked)}
                    aria-label={`Select ${name ? `${name}, ` : ""}${row.email}`}
                  />
                  <Avatar name={row.first_name} email={row.email} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-zinc-800">
                      {name || row.email}
                    </span>
                    {name && (
                      <span className="block truncate text-xs text-zinc-500">
                        {row.email}
                      </span>
                    )}
                  </span>
                </label>
              );
            })
          ) : null}
        </div>
        {!loading && !error && (
          <Pagination
            page={page}
            total={data.total}
            onPage={(next) => {
              setLoading(true);
              setPage(next);
            }}
          />
        )}
      </div>
      <div className="dialog-footer">
        <Button type="button" variant="primary" onClick={onClose}>
          Done · {selectedIds.length.toLocaleString()} selected
        </Button>
      </div>
    </Modal>
  );
}
