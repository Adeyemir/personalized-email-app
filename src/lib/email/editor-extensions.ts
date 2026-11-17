import StarterKit from "@tiptap/starter-kit";
import { safeEmailLink } from "./document";

export function emailEditorExtensions() {
  return [
    StarterKit.configure({
      blockquote: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      listKeymap: false,
      code: false,
      codeBlock: false,
      heading: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      dropcursor: false,
      gapcursor: false,
      trailingNode: false,
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        isAllowedUri: safeEmailLink,
        HTMLAttributes: {
          target: null,
          rel: "noopener noreferrer",
          class: null,
        },
      },
    }),
  ];
}
