"use client";
import { useEffect, useState } from "react";
import { Palette, Save, Trash2 } from "lucide-react";
import { emailDesign, type EmailDesign } from "@/lib/email/design";
import { api } from "./client-api";
import { Button, Notice } from "./ui";
import { Modal } from "./modal";
type Template = { id: string; name: string; design: EmailDesign };
export function EmailStyle({
  design,
  onChange,
  onChooseLogo,
  disabled,
}: {
  design: EmailDesign;
  onChange: (value: EmailDesign) => void;
  onChooseLogo: () => void;
  disabled: boolean;
}) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ rows: Template[] }>("/api/email-templates", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setTemplates(result.rows);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, []);
  const active = templates.find((template) => template.id === templateId);
  return (
    <details className="email-style-panel">
      <summary>
        <Palette size={14} /> Layout & branding{" "}
        <span>{design.layout === "branded" ? "Branded" : "Simple"}</span>
      </summary>
      <div className="space-y-4 p-5">
        {error && <Notice error>{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        <fieldset disabled={disabled || busy} className="space-y-4">
          <label className="block text-xs font-medium">
            Email layout
            <select
              value={design.layout}
              onChange={(event) =>
                onChange({
                  ...design,
                  layout: event.target.value as EmailDesign["layout"],
                })
              }
            >
              <option value="plain">Simple email</option>
              <option value="branded">Branded email</option>
            </select>
          </label>
          {design.layout === "branded" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" onClick={onChooseLogo}>
                  {design.logoAssetId ? "Change logo" : "Add logo"}
                </Button>
                {design.logoAssetId && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onChange({ ...design, logoAssetId: null })}
                  >
                    Remove logo
                  </Button>
                )}
              </div>
              <label className="block text-xs font-medium">
                Accent colour
                <div className="mt-2 flex items-center gap-3">
                  <input
                    type="color"
                    className="brand-color-input"
                    value={design.accentColor}
                    onChange={(event) =>
                      onChange({ ...design, accentColor: event.target.value })
                    }
                  />
                  <span className="font-mono font-normal text-zinc-500">
                    {design.accentColor}
                  </span>
                </div>
              </label>
              <label className="block text-xs font-medium">
                Heading{" "}
                <span className="font-normal text-zinc-400">Optional</span>
                <input
                  value={design.heading}
                  maxLength={150}
                  onChange={(event) =>
                    onChange({ ...design, heading: event.target.value })
                  }
                  placeholder="A clear introduction to your message"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium">
                  Button label{" "}
                  <span className="font-normal text-zinc-400">Optional</span>
                  <input
                    value={design.buttonLabel}
                    maxLength={60}
                    onChange={(event) =>
                      onChange({ ...design, buttonLabel: event.target.value })
                    }
                    placeholder="e.g. Read the update"
                  />
                </label>
                <label className="block text-xs font-medium">
                  Button link
                  <input
                    type="url"
                    value={design.buttonUrl}
                    maxLength={2000}
                    onChange={(event) =>
                      onChange({ ...design, buttonUrl: event.target.value })
                    }
                    placeholder="https://…"
                  />
                </label>
              </div>
            </>
          )}
          <div className="border-t border-zinc-100 pt-4">
            <label className="block text-xs font-medium">
              Saved layouts
              <select
                value={templateId}
                onChange={(event) => {
                  const template = templates.find(
                    (item) => item.id === event.target.value,
                  );
                  setTemplateId(event.target.value);
                  if (template) {
                    onChange({
                      ...emailDesign.parse(template.design),
                      images: design.images,
                    });
                    setNotice(
                      "Layout applied. Your message and recipients are unchanged.",
                    );
                  }
                }}
              >
                <option value="">Choose a saved layout</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
            {active && (
              <Button
                type="button"
                variant="ghost"
                className="mt-2"
                onClick={() => setRemoving(true)}
              >
                <Trash2 size={13} />
                Delete saved layout
              </Button>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium">
              Save this layout for later
              <input
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Monthly updates"
              />
            </label>
            <Button
              type="button"
              className="mt-2"
              disabled={!name.trim()}
              loading={busy}
              onClick={async () => {
                setError("");
                setNotice("");
                const checked = emailDesign.safeParse(design);
                if (!checked.success) {
                  setError(checked.error.issues[0].message);
                  return;
                }
                setBusy(true);
                try {
                  const template = await api<Template>("/api/email-templates", {
                    method: "POST",
                    body: JSON.stringify({ name, design: checked.data }),
                  });
                  setTemplates((current) => [template, ...current]);
                  setTemplateId(template.id);
                  setName("");
                  setNotice("Layout saved. Reuse it in any draft.");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Save size={13} />
              Save layout
            </Button>
            <p className="mt-2 text-xs leading-5 text-zinc-400">
              Saves the design and logo. The message, subject, images in the
              body, and recipient choices stay with each campaign.
            </p>
          </div>
        </fieldset>
      </div>
      <Modal
        open={removing}
        onClose={() => {
          if (!busy) setRemoving(false);
        }}
        title="Delete this saved layout?"
        description="Campaigns that already use this design keep their own copy."
      >
        <div className="dialog-body text-sm">{active?.name}</div>
        <div className="dialog-footer">
          <Button
            type="button"
            disabled={busy}
            onClick={() => setRemoving(false)}
          >
            Keep layout
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (!active) return;
              setBusy(true);
              setError("");
              try {
                await api(`/api/email-templates/${active.id}`, {
                  method: "DELETE",
                });
                setTemplates((current) =>
                  current.filter((template) => template.id !== active.id),
                );
                setTemplateId("");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
                setRemoving(false);
              }
            }}
          >
            Delete layout
          </Button>
        </div>
      </Modal>
    </details>
  );
}
