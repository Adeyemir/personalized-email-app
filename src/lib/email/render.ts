import {
  imageBlock,
  plainDesign,
  type EmailDesign,
  type RenderImage,
} from "./design";
import { emailDocument, documentText, type EmailDocument } from "./document";
export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
export function personalize(
  s: string,
  first: string | null | undefined,
): string {
  return s.replace(/{{first_name}}/g, () => first?.trim() || "there");
}
function inline(s: string, first?: string | null): string {
  const token =
    /{{first_name}}|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let result = "";
  let last = 0;
  for (const m of s.matchAll(token)) {
    result += escapeHtml(s.slice(last, m.index));
    if (m[0] === "{{first_name}}")
      result += escapeHtml(first?.trim() || "there");
    else if (m[1])
      result += `<strong>${escapeHtml(personalize(m[1], first))}</strong>`;
    else if (m[2]) result += `<em>${escapeHtml(personalize(m[2], first))}</em>`;
    else {
      let safe = false;
      try {
        const u = new URL(m[4]);
        safe =
          ["https:", "http:"].includes(u.protocol) &&
          !u.username &&
          !u.password &&
          !m[4].includes("{{");
      } catch {}
      result += safe
        ? `<a href="${escapeHtml(m[4])}" rel="noopener noreferrer">${escapeHtml(personalize(m[3], first))}</a>`
        : escapeHtml(personalize(m[0], first));
    }
    last = m.index! + m[0].length;
  }
  return result + escapeHtml(s.slice(last));
}
export function renderEmail(
  campaign: {
    subject: string;
    body: string;
    design?: EmailDesign;
    document?: EmailDocument | null;
  },
  first: string | null | undefined,
  postalAddress: string,
  unsubscribeUrl?: string,
  options: { brandName?: string; images?: Record<string, RenderImage> } = {},
) {
  const design = campaign.design ?? plainDesign;
  const branded = design.layout === "branded";
  const accent = /^#[0-9a-f]{6}$/i.test(design.accentColor)
    ? design.accentColor
    : "#18181b";
  function image(id: string, alt: string, logo = false) {
    const asset = options.images?.[id];
    if (
      !asset ||
      !/^(?:cid:asset-[a-f0-9-]{36}|data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+)$/i.test(
        asset.src,
      )
    )
      return `<span style="color:#71717a">[Image: ${escapeHtml(personalize(alt, first))}]</span>`;
    const factor = Math.min(
      1,
      (logo ? 160 : 600) / asset.width,
      logo ? 60 / asset.height : 1,
    );
    const width = Math.max(1, Math.round(asset.width * factor));
    const height = Math.max(1, Math.round(asset.height * factor));
    return `<img src="${escapeHtml(asset.src)}" alt="${escapeHtml(personalize(alt, first))}" width="${width}" height="${height}" style="display:block;${logo ? "width:auto;" : "width:100%;"}max-width:${width}px;height:auto;border:0;border-radius:4px">`;
  }
  const subject = personalize(campaign.subject, first).replace(
    /[\r\n\0]/g,
    " ",
  );
  const body = campaign.body.replace(/\r\n?/g, "\n");
  const document = campaign.document
    ? emailDocument.parse(campaign.document)
    : null;
  const rich = document?.content
    .map(
      (block) =>
        `<p style="margin:0 0 18px">${
          block.content
            .map((node) => {
              if (node.type === "hardBreak") return "<br>";
              let html = escapeHtml(personalize(node.text, first)).replace(
                /\r\n?|\n/g,
                "<br>",
              );
              for (const mark of node.marks ?? []) {
                if (mark.type === "bold") html = `<strong>${html}</strong>`;
                else if (mark.type === "italic") html = `<em>${html}</em>`;
                else
                  html = `<a href="${escapeHtml(mark.attrs.href)}" rel="noopener noreferrer">${html}</a>`;
              }
              return html;
            })
            .join("") || "<br>"
        }</p>`,
    )
    .join("");
  const main =
    (rich ??
      body
        .split(/\n{2,}/)
        .map(
          (p) =>
            `<p style="margin:0 0 18px">${p
              .split("\n")
              .map((line) => {
                const match = line.match(imageBlock);
                return match
                  ? image(match[2].toLowerCase(), match[1])
                  : inline(line, first);
              })
              .join("<br>")}</p>`,
        )
        .join("")) +
    (design.images ?? [])
      .map(
        (entry) =>
          `<p style="margin:0 0 18px">${image(entry.assetId, entry.alt)}</p>`,
      )
      .join("");
  const footer = unsubscribeUrl
    ? `<p style="margin:12px 0 0"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#52525b;text-decoration:underline">Unsubscribe</a></p>`
    : '<p style="margin:12px 0 0">Test email — unsubscribe link appears in campaign emails.</p>';
  const heading =
    branded && design.heading
      ? `<h1 style="margin:0 0 22px;font-size:26px;line-height:1.3;font-weight:600">${escapeHtml(design.heading)}</h1>`
      : "";
  let button = "";
  if (branded && design.buttonLabel && design.buttonUrl) {
    try {
      const url = new URL(design.buttonUrl);
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !design.buttonUrl.includes("{{")
      ) {
        const rgb = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
        const linear = rgb.map((value) => {
          const s = value / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        const luminance =
          linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
        const ink = luminance > 0.179 ? "#000000" : "#ffffff";
        button = `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 26px"><tr><td bgcolor="${accent}" style="border-radius:6px"><a href="${escapeHtml(design.buttonUrl)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:${ink};text-decoration:none">${escapeHtml(design.buttonLabel)}</a></td></tr></table>`;
      }
    } catch {}
  }
  const header = branded
    ? `<tr><td style="padding:22px 0 24px;border-top:4px solid ${accent};font-family:Arial,sans-serif;font-size:16px;font-weight:600">${design.logoAssetId ? image(design.logoAssetId, options.brandName ?? "Logo", true) : escapeHtml(options.brandName ?? "")}</td></tr>`
    : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#ffffff;color:#18181b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:32px 20px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px">${header}<tr><td style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;text-align:left">${heading}${main}${button}</td></tr><tr><td style="padding-top:10px"><table role="presentation" width="320" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:320px"><tr><td style="border-top:1px solid #e4e4e7;padding-top:16px;font-family:Arial,sans-serif;font-size:12px;line-height:1.6;color:#71717a;text-align:left;overflow-wrap:break-word"><p style="margin:0">${escapeHtml(postalAddress).replace(/\r\n?|\n/g, "<br>")}</p>${footer}</td></tr></table></td></tr></table></td></tr></table></body></html>`;
  const plain = document
    ? documentText(document, true)
    : body
        .replace(/^!\[([^\]\r\n]+)\]\(asset:[a-f0-9-]{36}\)$/gim, "[Image: $1]")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)");
  return {
    subject,
    html,
    text: `${branded && design.heading ? design.heading + "\n\n" : ""}${personalize(plain, first)}${(design.images ?? []).map((entry) => "\n\n[Image: " + personalize(entry.alt, first) + "]").join("")}${button ? "\n\n" + design.buttonLabel + ": " + design.buttonUrl : ""}\n\n---\n${postalAddress}\n${unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : "Test email — unsubscribe link appears in campaign emails."}`,
  };
}
