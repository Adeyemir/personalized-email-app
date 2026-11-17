"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { MAX_UPLOAD_BYTES, type RenderImage } from "@/lib/email/design";
import type { Asset } from "@/lib/email/assets";
import { api } from "./client-api";
import { Modal } from "./modal";
import { Button, EmptyState, Notice, Pagination } from "./ui";

export function useImagePreviews(key: string) {
  const [images, setImages] = useState<Record<string, RenderImage>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const ids = key ? key.split(",") : [];
    void Promise.all(
      ids.map(async (id) => {
        const response = await fetch(`/api/email-assets/${id}`, {
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error(
            "An image preview could not load. Choose the image again or reload this draft.",
          );
        const width = Number(response.headers.get("X-Image-Width"));
        const height = Number(response.headers.get("X-Image-Height"));
        if (!(width >= 1 && width <= 1600 && height >= 1 && height <= 1600))
          throw new Error("Invalid image preview.");
        const blob = await response.blob();
        const src = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () =>
            reject(new Error("Image preview could not be read."));
          reader.readAsDataURL(blob);
        });
        return [id, { src, width, height }] as const;
      }),
    )
      .then((entries) => {
        if (!controller.signal.aborted) {
          setImages(Object.fromEntries(entries));
          setError("");
        }
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [key]);
  return { images, error };
}

export function EmailImages({
  purpose,
  onChoose,
  onClose,
}: {
  purpose: "body" | "logo";
  onChoose: (id: string, alt: string) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Asset | null>(null);
  const [removing, setRemoving] = useState<Asset | null>(null);
  const [alt, setAlt] = useState("");
  const [page, setPage] = useState(1);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ rows: Asset[] }>("/api/email-assets", {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setRows(data.rows);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  function choose(asset: Asset) {
    setSelected(asset);
    setAlt(asset.filename.replace(/\.[^.]+$/, ""));
  }
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (
      !file.size ||
      file.size > MAX_UPLOAD_BYTES ||
      !["image/png", "image/jpeg"].includes(file.type)
    ) {
      setError("Choose a PNG or JPEG image no larger than 2 MiB.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const asset = await api<Asset>("/api/email-assets", {
        method: "POST",
        body: form,
      });
      setRows((current) => [asset, ...current]);
      setPage(1);
      choose(asset);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  return (
    <>
      <Modal
        open
        onClose={() => {
          if (!busy) onClose();
        }}
        title={purpose === "logo" ? "Choose your logo" : "Add an image"}
        description="Upload from your device or reuse an image. PNG and JPEG, up to 2 MiB. Images travel with the email."
        wide
      >
        <div className="dialog-body space-y-4">
          {error && <Notice error>{error}</Notice>}
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            aria-label="Upload PNG or JPEG"
            disabled={busy}
            onChange={(event) => void upload(event.target.files?.[0])}
          />
          <Button
            type="button"
            disabled={busy || loading}
            loading={busy}
            onClick={() => fileInput.current?.click()}
          >
            <Upload size={15} /> Upload image
          </Button>
          {loading ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-zinc-500"
            >
              <Loader2 size={15} className="animate-spin" />
              Loading your images…
            </p>
          ) : !rows.length ? (
            <EmptyState
              icon={<ImagePlus size={24} />}
              title="Your image library starts here"
              description="Add a logo, banner, or photo. You can reuse it in future emails."
            />
          ) : (
            <>
              <div className="space-y-2">
                {rows.slice((page - 1) * 25, page * 25).map((asset) => (
                  <div
                    key={asset.id}
                    className={`image-library-row ${selected?.id === asset.id ? "image-library-selected" : ""}`}
                  >
                    <button
                      type="button"
                      className="image-library-choice"
                      disabled={busy}
                      aria-pressed={selected?.id === asset.id}
                      onClick={() => choose(asset)}
                    >
                      <Image
                        unoptimized
                        src={`/api/email-assets/${asset.id}`}
                        width={64}
                        height={48}
                        alt=""
                        className="h-12 w-16 rounded object-contain"
                      />
                      <span className="min-w-0 text-left">
                        <span className="block truncate text-sm font-medium">
                          {asset.filename}
                        </span>
                        <span className="block text-xs text-zinc-500">
                          {asset.width} × {asset.height} ·{" "}
                          {Math.ceil(asset.bytes / 1024)} KB
                        </span>
                      </span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="btn-square"
                      aria-label={`Remove ${asset.filename}`}
                      disabled={busy}
                      onClick={() => setRemoving(asset)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                ))}
              </div>
              <Pagination page={page} total={rows.length} onPage={setPage} />
            </>
          )}
          {purpose === "body" && selected && (
            <label className="block text-xs font-medium">
              Image description
              <input
                value={alt}
                maxLength={180}
                onChange={(event) => setAlt(event.target.value)}
                placeholder="Describe this image for readers"
              />
              <span className="mt-1 block font-normal text-zinc-500">
                Shown when images are blocked and read by screen readers.
              </span>
            </label>
          )}
        </div>
        <div className="dialog-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={
              busy ||
              !selected ||
              (purpose === "body" && (!alt.trim() || /[\r\n]/.test(alt)))
            }
            onClick={() => {
              if (selected) onChoose(selected.id, alt.trim());
            }}
          >
            {purpose === "logo" ? "Use this logo" : "Insert image"}
          </Button>
        </div>
      </Modal>
      <Modal
        open={!!removing}
        onClose={() => {
          if (!busy) setRemoving(null);
        }}
        title="Remove this image?"
        description="Images used by campaigns or saved templates are kept so existing emails continue to work."
      >
        <div className="dialog-body text-sm">{removing?.filename}</div>
        <div className="dialog-footer">
          <Button
            type="button"
            disabled={busy}
            onClick={() => setRemoving(null)}
          >
            Keep image
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (!removing) return;
              setBusy(true);
              setError("");
              try {
                await api(`/api/email-assets/${removing.id}`, {
                  method: "DELETE",
                });
                setRows((current) =>
                  current.filter((asset) => asset.id !== removing.id),
                );
                if (selected?.id === removing.id) setSelected(null);
                setPage(1);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
                setRemoving(null);
              }
            }}
          >
            Remove image
          </Button>
        </div>
      </Modal>
    </>
  );
}
