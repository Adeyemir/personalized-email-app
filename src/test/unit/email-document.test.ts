import { expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { emailEditorExtensions } from "@/lib/email/editor-extensions";
import {
  emailDocument,
  legacyDocument,
  documentText,
} from "@/lib/email/document";
import { renderEmail } from "@/lib/email/render";
import { campaignInput } from "@/lib/campaigns/validation";

it("toggles bold and italic on the real editor model without adding formatting characters", () => {
  const editor = new Editor({
    element: null,
    extensions: emailEditorExtensions(),
    content: legacyDocument("Hello there"),
  });
  try {
    editor.commands.setTextSelection({ from: 1, to: 6 });
    editor.commands.toggleBold();
    editor.commands.toggleItalic();
    const doc = emailDocument.parse(editor.getJSON());
    expect(documentText(doc)).toBe("Hello there");
    expect(doc.content[0].content[0]).toMatchObject({
      type: "text",
      text: "Hello",
      marks: expect.arrayContaining([{ type: "bold" }, { type: "italic" }]),
    });
    const rendered = renderEmail(
      { subject: "s", body: documentText(doc), document: doc },
      null,
      "Address",
    );
    expect(rendered.html).toContain("<strong>Hello</strong>");
    expect(rendered.html).toContain("<em>");
    expect(rendered.text).not.toContain("**");
    editor.commands.toggleBold();
    expect(
      emailDocument.parse(editor.getJSON()).content[0].content[0].type,
    ).toBe("text");
    expect(editor.isActive("bold")).toBe(false);
  } finally {
    editor.destroy();
  }
});
it("keeps entered links and hard breaks in the editor model and plain-text alternative", () => {
  const editor = new Editor({
    element: null,
    extensions: emailEditorExtensions(),
    content: legacyDocument("Read more"),
  });
  try {
    editor.commands.setTextSelection({ from: 1, to: 10 });
    expect(
      editor.commands.setLink({ href: "https://example.test/update" }),
    ).toBe(true);
    const doc = emailDocument.parse(editor.getJSON());
    expect(documentText(doc)).toBe("Read more");
    expect(documentText(doc, true)).toBe(
      "Read more (https://example.test/update)",
    );
    expect(editor.commands.setLink({ href: "javascript:alert(1)" })).toBe(
      false,
    );
    const breaks = emailDocument.parse({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "One" },
            { type: "hardBreak", marks: [{ type: "bold" }] },
            { type: "text", text: "Two" },
          ],
        },
      ],
    });
    expect(documentText(breaks)).toBe("One\nTwo");
  } finally {
    editor.destroy();
  }
});
it("converts existing drafts to visible formatting without interpreting HTML", () => {
  const doc = emailDocument.parse(
    legacyDocument(
      "Hi **{{first_name}}**\nA *short* note.\n\n[Read more](https://example.test/) <script>alert(1)</script>",
    ),
  );
  expect(documentText(doc)).toBe(
    "Hi {{first_name}}\nA short note.\n\nRead more <script>alert(1)</script>",
  );
  const rendered = renderEmail(
    { subject: "s", body: documentText(doc), document: doc },
    '<img src=x onerror="alert(1)">',
    "Address",
  );
  expect(rendered.html).toContain("<strong>&lt;img");
  expect(rendered.html).toContain("<em>short</em>");
  expect(rendered.html).toContain('href="https://example.test/"');
  expect(rendered.html).not.toContain("<script>");
  expect(rendered.html).not.toContain("<img src=x");
});
it("rejects unsafe nodes and links while discarding untrusted link attributes", () => {
  for (const node of [
    { type: "html", html: "<script>bad()</script>" },
    { type: "image", attrs: { src: "https://remote.test/pixel" } },
    {
      type: "text",
      text: "x",
      marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
    },
  ]) {
    expect(
      emailDocument.safeParse({
        type: "doc",
        content: [{ type: "paragraph", content: [node] }],
      }).success,
    ).toBe(false);
  }
  const doc = emailDocument.parse({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Safe",
            marks: [
              {
                type: "link",
                attrs: {
                  href: "https://example.test/",
                  target: "_top",
                  style: "position:fixed",
                  onclick: "bad()",
                },
              },
            ],
          },
        ],
      },
    ],
  });
  expect(JSON.stringify(doc)).not.toContain("onclick");
  expect(JSON.stringify(doc)).not.toContain("position:fixed");
  expect(
    renderEmail({ subject: "s", body: "Safe", document: doc }, null, "Address")
      .html,
  ).toContain('rel="noopener noreferrer"');
});
it("does not interpret literal stars as formatting in visual documents and rejects conflicting message text", () => {
  const doc = emailDocument.parse({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Literal **stars**" }],
      },
    ],
  });
  const rendered = renderEmail(
    { subject: "s", body: documentText(doc), document: doc },
    null,
    "Address",
  );
  expect(rendered.html).toContain("Literal **stars**");
  expect(rendered.html).not.toContain("<strong>");
  expect(
    campaignInput.safeParse({
      name: "n",
      subject: "s",
      body: "Different",
      document: doc,
    }).success,
  ).toBe(false);
  expect(
    campaignInput.safeParse({
      name: "n",
      subject: "s",
      body: documentText(doc),
      document: doc,
    }).success,
  ).toBe(true);
});
it("bounds document complexity and unknown placeholders", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: Array.from({ length: 5000 }, () => ({
          type: "text",
          text: "x",
        })),
      },
    ],
  };
  expect(emailDocument.safeParse(doc).success).toBe(false);
  const unknown = legacyDocument("Hi {{last_name}}");
  expect(
    campaignInput.safeParse({
      name: "n",
      subject: "s",
      body: documentText(unknown),
      document: unknown,
    }).success,
  ).toBe(false);
});
