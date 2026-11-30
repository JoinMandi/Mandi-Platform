/**
 * The one email layout, from Evelien's v4 board "9 · Emails to her". Pure.
 *
 * HTML for Gmail and Outlook: 600 px, nested tables, inline styles only (the
 * one <style> block just narrows the side padding on phones). Gradients sit
 * on top of a solid bgcolor, so Outlook, which ignores gradients, shows the
 * solid colour. No web fonts, no tracking pixel, no tracked links; the logo is
 * the only image. Every email also gets a plain-text part with the same words.
 *
 * Copy may carry **bold** and line breaks ("\n"). Everything else is escaped.
 */

export const FONT = "Montserrat, Arial, sans-serif";

export const COLOURS = {
  ink: "#2C1810",
  body: "#4A352B",
  soft: "#5A4236",
  link: "#B8431F",
  line: "#F6E0CC",
  footer: "#FFF9F1",
  white: "#FFFFFF",
  bannerSolid: "#FFAA4F",
  thanksSolid: "#FFD66B",
  buttonSolid: "#FFAA4F",
  outline: "#F7A267",
  outlineText: "#A63A1F",
  card: "#FFF1CF",
} as const;

const BANNER_GRADIENT = "linear-gradient(135deg,#FFD66B 0%,#FFAA4F 48%,#F47B4C 100%)";
const THANKS_GRADIENT = "linear-gradient(135deg,#FFF0B8 0%,#FFD66B 40%,#FFAA4F 100%)";
const SUN = "radial-gradient(circle at 92% 0%,rgba(255,255,255,0.55) 0,rgba(255,255,255,0) 130px)";
const BUTTON_GRADIENT = "linear-gradient(90deg,#FFC94F 0%,#FF9A4D 55%,#F47B4C 100%)";
const STEP_GRADIENT = "linear-gradient(135deg,#FFC94F 0%,#F47B4C 100%)";
const CARD_GRADIENT = "linear-gradient(135deg,#FFF1CF 0%,#FFE3D1 100%)";

export type Block =
  | { kind: "heading"; text: string }
  /** body: 15 px; lead: 15 px bold in ink; small: 12 px. */
  | { kind: "p"; text: string; tone?: "body" | "lead" | "small"; italic?: boolean }
  | { kind: "steps"; items: string[]; small?: boolean }
  | { kind: "card"; blocks: Block[] }
  | { kind: "button"; label: string; href: string; variant?: "primary" | "secondary" };

export interface FooterLink {
  label: string;
  href: string;
}

export interface LayoutEmail {
  lang: string;
  subject: string;
  preheader: string;
  banner: { label?: string; variant: "warm" | "thanks" };
  logo: { src: string; alt: string };
  blocks: Block[];
  footer: { lead?: string; links: FooterLink[]; crisis: string; company: string };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** **bold** and line breaks to HTML, everything else escaped. */
export function inlineHtml(text: string, boldColour?: string): string {
  return text
    .split("**")
    .map((part, i) => {
      const safe = escapeHtml(part).replace(/\n/g, "<br>");
      if (i % 2 === 0) return safe;
      const colour = boldColour ? `color:${boldColour};` : "";
      return `<strong style="font-weight:700;${colour}">${safe}</strong>`;
    })
    .join("");
}

/** The same text with its markup dropped, for the plain-text part. */
export function inlineText(text: string): string {
  return text.replace(/\*\*/g, "");
}

const P_BASE = `margin:0;font-family:${FONT};`;

function paragraph(b: Extract<Block, { kind: "p" }>): string {
  const tone = b.tone ?? "body";
  const size =
    tone === "small"
      ? `font-size:12px;line-height:1.5;color:${COLOURS.soft};`
      : tone === "lead"
        ? `font-size:15px;line-height:1.55;font-weight:700;color:${COLOURS.ink};`
        : `font-size:15px;line-height:1.55;color:${COLOURS.body};`;
  const italic = b.italic ? "font-style:italic;" : "";
  return `<p style="${P_BASE}${size}${italic}">${inlineHtml(b.text, tone === "small" ? COLOURS.ink : undefined)}</p>`;
}

function steps(b: Extract<Block, { kind: "steps" }>, gap: number): string {
  const text = b.small
    ? `font-size:12px;line-height:1.5;color:${COLOURS.soft};`
    : `font-size:15px;line-height:1.55;color:${COLOURS.body};`;
  const rows = b.items
    .map((item, i) => {
      const pad = i === 0 ? 0 : gap;
      return (
        `<tr>` +
        `<td width="26" valign="top" style="width:26px;padding-top:${pad}px;">` +
        `<div style="width:26px;height:26px;line-height:26px;border-radius:999px;background-color:${COLOURS.buttonSolid};background-image:${STEP_GRADIENT};text-align:center;font-family:${FONT};font-size:12px;font-weight:700;color:${COLOURS.ink};">${i + 1}</div>` +
        `</td>` +
        `<td valign="top" style="padding-top:${pad}px;padding-left:12px;">` +
        `<p style="${P_BASE}${text}">${inlineHtml(item, COLOURS.ink)}</p>` +
        `</td>` +
        `</tr>`
      );
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
}

function button(b: Extract<Block, { kind: "button" }>): string {
  const href = escapeHtml(b.href);
  const label = escapeHtml(b.label);
  if (b.variant === "secondary") {
    return (
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
      `<td align="center" bgcolor="${COLOURS.white}" style="border:2px solid ${COLOURS.outline};border-radius:999px;background-color:${COLOURS.white};">` +
      `<a href="${href}" style="display:inline-block;padding:11px 24px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:${COLOURS.outlineText};text-decoration:none;border-radius:999px;">${label}</a>` +
      `</td></tr></table>`
    );
  }
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td align="center" bgcolor="${COLOURS.buttonSolid}" style="border-radius:999px;background-color:${COLOURS.buttonSolid};background-image:${BUTTON_GRADIENT};">` +
    `<a href="${href}" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:${COLOURS.ink};text-decoration:none;border-radius:999px;">${label}</a>` +
    `</td></tr></table>`
  );
}

function blockHtml(b: Block, inCard: boolean): string {
  switch (b.kind) {
    case "heading":
      return `<h1 style="${P_BASE}font-size:24px;line-height:1.2;font-weight:700;color:${COLOURS.ink};">${inlineHtml(b.text)}</h1>`;
    case "p":
      return paragraph(b);
    case "steps":
      return steps(b, inCard ? 8 : 13);
    case "button":
      return button(b);
    case "card":
      return (
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
        `<td bgcolor="${COLOURS.card}" style="padding:16px 18px;border-radius:18px;background-color:${COLOURS.card};background-image:${CARD_GRADIENT};">` +
        stack(b.blocks, 8, true) +
        `</td></tr></table>`
      );
  }
}

/** Blocks one under another, `gap` px apart (padding, since Outlook drops margins). */
function stack(blocks: Block[], gap: number, inCard: boolean): string {
  const rows = blocks
    .map((b, i) => `<tr><td style="padding-top:${i === 0 ? 0 : gap}px;">${blockHtml(b, inCard)}</td></tr>`)
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
}

export function renderLayoutHtml(e: LayoutEmail): string {
  const bannerSolid = e.banner.variant === "thanks" ? COLOURS.thanksSolid : COLOURS.bannerSolid;
  const bannerGradient = e.banner.variant === "thanks" ? THANKS_GRADIENT : BANNER_GRADIENT;
  const label = e.banner.label
    ? `<td align="right" valign="middle" style="font-family:${FONT};font-size:13px;font-weight:700;line-height:1.3;color:${COLOURS.ink};">${escapeHtml(e.banner.label)}</td>`
    : "";
  const footerParts = [
    ...(e.footer.lead ? [inlineHtml(e.footer.lead)] : []),
    ...e.footer.links.map(
      (l) => `<a href="${escapeHtml(l.href)}" style="color:${COLOURS.link};text-decoration:underline;">${escapeHtml(l.label)}</a>`,
    ),
    escapeHtml(e.footer.crisis),
    escapeHtml(e.footer.company),
  ];
  // The lead sentence ends with its own full stop, then a space, as on the board.
  const footer = e.footer.lead
    ? `${footerParts[0]} ${footerParts.slice(1).join(" &middot; ")}`
    : footerParts.join(" &middot; ");

  return [
    `<!DOCTYPE html>`,
    `<html lang="${escapeHtml(e.lang)}" xmlns="http://www.w3.org/1999/xhtml">`,
    `<head>`,
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<meta name="x-apple-disable-message-reformatting">`,
    `<meta name="color-scheme" content="light">`,
    `<meta name="supported-color-schemes" content="light">`,
    `<title>${escapeHtml(e.subject)}</title>`,
    `<style>@media only screen and (max-width:480px){.mandi-pad{padding-left:20px !important;padding-right:20px !important;}.mandi-outer{padding:12px 8px !important;}}</style>`,
    `</head>`,
    `<body style="margin:0;padding:0;background-color:${COLOURS.white};">`,
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${COLOURS.white};">${escapeHtml(e.preheader)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOURS.white}" style="background-color:${COLOURS.white};">`,
    `<tr><td align="center" class="mandi-outer" style="padding:24px 12px;">`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border:1px solid ${COLOURS.line};border-radius:22px;border-collapse:separate;background-color:${COLOURS.white};">`,
    // Banner
    `<tr><td class="mandi-pad" bgcolor="${bannerSolid}" style="padding:22px 30px;border-radius:21px 21px 0 0;background-color:${bannerSolid};background-image:${SUN},${bannerGradient};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`,
    `<td valign="middle"><img src="${escapeHtml(e.logo.src)}" width="84" height="37" alt="${escapeHtml(e.logo.alt)}" style="display:block;width:84px;height:auto;border:0;outline:none;text-decoration:none;font-family:${FONT};font-size:16px;font-weight:700;color:${COLOURS.ink};"></td>`,
    label,
    `</tr></table>`,
    `</td></tr>`,
    // Body
    `<tr><td class="mandi-pad" style="padding:26px 30px;">`,
    stack(e.blocks, 13, false),
    `</td></tr>`,
    // Footer
    `<tr><td class="mandi-pad" bgcolor="${COLOURS.footer}" style="padding:16px 30px;border-top:1px solid ${COLOURS.line};border-radius:0 0 21px 21px;background-color:${COLOURS.footer};">`,
    `<p style="${P_BASE}font-size:12px;line-height:1.5;color:${COLOURS.soft};">${footer}</p>`,
    `</td></tr>`,
    `</table>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("\n");
}

function blockText(b: Block): string {
  switch (b.kind) {
    case "heading":
    case "p":
      return inlineText(b.text);
    case "steps":
      return b.items.map((item, i) => `${i + 1}. ${inlineText(item)}`).join("\n");
    case "button":
      return `${b.label}: ${b.href}`;
    case "card":
      return b.blocks.map(blockText).join("\n\n");
  }
}

/**
 * The plain-text part: the same words, links written out. The footer follows
 * a "--" line, one item per line.
 */
export function renderLayoutText(e: LayoutEmail): string {
  const head = e.banner.label ? [e.banner.label] : [];
  const body = [...head, ...e.blocks.map(blockText)].join("\n\n");
  const footer = [
    ...(e.footer.lead ? [inlineText(e.footer.lead)] : []),
    ...e.footer.links.map((l) => `${l.label}: ${l.href}`),
    e.footer.crisis,
    e.footer.company,
  ].join("\n");
  return `${body}\n\n--\n${footer}\n`;
}
