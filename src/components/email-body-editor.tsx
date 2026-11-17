"use client";
import { useEffect, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { emailEditorExtensions } from "@/lib/email/editor-extensions";
import {
  Bold,
  Italic,
  Link2,
  Braces,
  ImagePlus,
  Undo2,
  Redo2,
} from "lucide-react";
import {
  emailDocument,
  documentText,
  safeEmailLink,
  type EmailDocument,
} from "@/lib/email/document";
import { Modal } from "./modal";
import { Button, Notice } from "./ui";

export function EmailBodyEditor({
  initial,
  disabled,
  onChange,
  onValidityChange,
  onImage,
}: {
  initial: EmailDocument;
  disabled: boolean;
  onChange: (document: EmailDocument, body: string) => void;
  onValidityChange: (message: string) => void;
  onImage: () => void;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkError, setLinkError] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    content: initial,
    extensions: emailEditorExtensions(),
    editorProps: {
      attributes: {
        id: "email-body",
        class: "email-body visual-email-body",
        role: "textbox",
        "aria-label": "Email body",
        "aria-multiline": "true",
        "data-placeholder": "Write your message…",
      },
    },
    onUpdate: ({ editor: current }) => {
      const parsed = emailDocument.safeParse(current.getJSON());
      if (!parsed.success) {
        onValidityChange(parsed.error.issues[0].message);
        return;
      }
      onValidityChange("");
      onChange(parsed.data, documentText(parsed.data));
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current?.isActive("bold") ?? false,
      italic: current?.isActive("italic") ?? false,
      link: current?.isActive("link") ?? false,
      undo: current?.can().undo() ?? false,
      redo: current?.can().redo() ?? false,
    }),
  });
  function openLink() {
    if (!editor) return;
    setLinkError("");
    if (editor.isActive("link"))
      editor.chain().focus().extendMarkRange("link").run();
    const { from, to } = editor.state.selection;
    setLinkLabel(editor.state.doc.textBetween(from, to, " "));
    setLinkUrl(String(editor.getAttributes("link").href ?? ""));
    setLinkOpen(true);
  }
  function saveLink() {
    if (!editor) return;
    const url = linkUrl.trim();
    if (!safeEmailLink(url) || !linkLabel.trim()) {
      setLinkError(
        "Add link text and a full HTTP or HTTPS address without credentials.",
      );
      return;
    }
    const { from, to } = editor.state.selection;
    if (
      from !== to &&
      editor.state.doc.textBetween(from, to, " ") === linkLabel
    )
      editor.chain().focus().setLink({ href: url }).run();
    else
      editor
        .chain()
        .focus()
        .insertContent({
          type: "text",
          text: linkLabel.trim(),
          marks: [{ type: "link", attrs: { href: url } }],
        })
        .run();
    setLinkOpen(false);
  }
  return (
    <>
      <div
        className="format-toolbar"
        role="toolbar"
        aria-label="Email formatting"
      >
        <button
          type="button"
          className="icon-button"
          aria-label="Upload or insert image"
          title="Add image"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onImage}
        >
          <ImagePlus size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Bold"
          title="Bold (Ctrl or Command B)"
          aria-pressed={active?.bold ?? false}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Italic"
          title="Italic (Ctrl or Command I)"
          aria-pressed={active?.italic ?? false}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Add or edit link"
          title="Add or edit link"
          aria-pressed={active?.link ?? false}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={openLink}
        >
          <Link2 size={15} />
        </button>
        <span className="toolbar-divider" />
        <button
          type="button"
          className="btn btn-ghost h-7! min-h-7! px-2! text-[10px]!"
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertContent({ type: "text", text: "{{first_name}}" })
              .run()
          }
        >
          <Braces size={13} />
          First name
        </button>
        <span className="ml-auto" />
        <button
          type="button"
          className="icon-button"
          aria-label="Undo"
          title="Undo"
          disabled={!active?.undo || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Redo"
          title="Redo"
          disabled={!active?.redo || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 size={14} />
        </button>
      </div>
      {!editor ? (
        <div className="email-body text-zinc-400" role="status">
          Loading editor…
        </div>
      ) : (
        <EditorContent editor={editor} />
      )}
      <Modal
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Add a link"
        description="Choose the text readers will see and where the link opens."
      >
        <div
          className="dialog-body space-y-4"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              saveLink();
            }
          }}
        >
          {linkError && <Notice error>{linkError}</Notice>}
          <label className="block text-xs font-medium">
            Link text
            <input
              value={linkLabel}
              maxLength={2000}
              onChange={(event) => setLinkLabel(event.target.value)}
              placeholder="e.g. Read the update"
            />
          </label>
          <label className="block text-xs font-medium">
            Website address
            <input
              type="url"
              disabled={!linkOpen}
              value={linkUrl}
              maxLength={2000}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://…"
            />
          </label>
        </div>
        <div className="dialog-footer">
          {active?.link && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                editor
                  ?.chain()
                  .focus()
                  .extendMarkRange("link")
                  .unsetLink()
                  .run();
                setLinkOpen(false);
              }}
            >
              Remove link
            </Button>
          )}
          <Button type="button" onClick={() => setLinkOpen(false)}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={saveLink}>
            Save link
          </Button>
        </div>
      </Modal>
    </>
  );
}
