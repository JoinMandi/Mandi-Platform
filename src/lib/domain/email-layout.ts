/**
 * The one email layout, from Evelien's v4 board "9 · Emails to her". Pure.
 *
 * HTML for Gmail and Outlook: 600 px, nested tables, inline styles. Every
 * background is drawn as a background-image gradient over a solid bgcolor:
 * Outlook desktop, which ignores gradients, shows the solid colour, and dark
 * modes that recolour background-color leave the image alone. No web fonts,
 * no tracking pixel, no tracked links; the logo is the only image. Every email
 * also gets a plain-text part with the same words.
 *
 * Dark mode: the board's light design is kept wherever the app allows.
 * - Apple Mail and others: color-scheme "light only" (meta and :root).
 * - Outlook.com and the Outlook apps: [data-ogsc] / [data-ogsb] rules put the
 *   board's text and background colours back.
 * - Gmail's apps invert text and background-color but not background-image,
 *   which would leave light text on a light gradient. So in Gmail only
 *   (`u + .m-body`) the background images are dropped and Gmail inverts text
 *   and background together, which keeps the text readable. The banner,
 *   pill button and step numbers are Mandi brown with cream text in Gmail
 *   (light mode too: Gmail can't tell an email which mode it is in).
 *
 * Copy may carry **bold** and line breaks ("\n"). Everything else is escaped.
 */

export const FONT = "Montserrat, 'Segoe UI', Helvetica, Arial, sans-serif";

export const COLOURS = {
  ink: "#2C1810",
  body: "#4A352B",
  soft: "#5A4236",
  link: "#B8431F",
  line: "#F6E0CC",
  footer: "#FFF9F1",
  white: "#FFFFFF",
  /** The board's orange under the banner, button and step gradients (Outlook shows the solid colour). */
  bannerSolid: "#FFAA4F",
  thanksSolid: "#FFD66B",
  buttonSolid: "#FFAA4F",
  outline: "#F7A267",
  outlineText: "#A63A1F",
  card: "#FFF1CF",
  badge: "#FFFBF3",
  /** Mandi brown: Gmail's banner, buttons and step numbers, with cream text. */
  brown: "#673C33",
  cream: "#FFFBF3",
} as const;

/** A flat colour as a gradient, so dark modes that recolour background-color leave it alone. */
const flat = (c: string) => `linear-gradient(${c},${c})`;

/** Background: solid bgcolor for Outlook desktop, then the gradient on top. */
function bg(solid: string, image: string): string {
  return `background-color:${solid};background-image:${image};`;
}

const BANNER_GRADIENT = "linear-gradient(135deg,#FFD66B 0%,#FFAA4F 48%,#F47B4C 100%)";
const THANKS_GRADIENT = "linear-gradient(135deg,#FFF0B8 0%,#FFD66B 40%,#FFAA4F 100%)";
const SUN = "radial-gradient(circle at 92% 0%,rgba(255,255,255,0.55) 0,rgba(255,255,255,0) 130px)";
const BUTTON_GRADIENT = "linear-gradient(90deg,#FFC94F 0%,#FF9A4D 55%,#F47B4C 100%)";
const STEP_GRADIENT = "linear-gradient(135deg,#FFC94F 0%,#F47B4C 100%)";
const CARD_GRADIENT = "linear-gradient(135deg,#FFF1CF 0%,#FFE3D1 100%)";

/**
 * Outlook.com and the Outlook apps mark what they recolour in dark mode with
 * data-ogsc (text) and data-ogsb (background); these put the board back.
 */
const OUTLOOK_DARK = [
  `[data-ogsc] .m-ink,.m-ink[data-ogsc]{color:${COLOURS.ink} !important;}`,
  `[data-ogsc] .m-body,.m-body[data-ogsc]{color:${COLOURS.body} !important;}`,
  `[data-ogsc] .m-soft,.m-soft[data-ogsc]{color:${COLOURS.soft} !important;}`,
  `[data-ogsc] .m-link,.m-link[data-ogsc]{color:${COLOURS.link} !important;}`,
  `[data-ogsc] .m-out,.m-out[data-ogsc]{color:${COLOURS.outlineText} !important;}`,
  `[data-ogsb] .m-bg-white,.m-bg-white[data-ogsb]{background-color:${COLOURS.white} !important;}`,
  `[data-ogsb] .m-bg-card,.m-bg-card[data-ogsb]{background-color:${COLOURS.card} !important;}`,
  `[data-ogsb] .m-bg-foot,.m-bg-foot[data-ogsb]{background-color:${COLOURS.footer} !important;}`,
  `[data-ogsb] .m-bg-banner,.m-bg-banner[data-ogsb]{background-color:${COLOURS.bannerSolid} !important;}`,
  `[data-ogsb] .m-bg-thanks,.m-bg-thanks[data-ogsb]{background-color:${COLOURS.thanksSolid} !important;}`,
  `[data-ogsb] .m-bg-btn,.m-bg-btn[data-ogsb]{background-color:${COLOURS.buttonSolid} !important;}`,
  `[data-ogsb] .m-bg-step,.m-bg-step[data-ogsb]{background-color:${COLOURS.buttonSolid} !important;}`,
  `[data-ogsb] .m-bg-badge,.m-bg-badge[data-ogsb]{background-color:${COLOURS.badge} !important;}`,
].join("");

/**
 * Gmail (its apps invert text and background-color in dark mode, never
 * background-image): drop the images so text and background invert together.
 * The orange banner, buttons and step numbers are mid-light and fall below AA
 * once inverted, so they are Mandi brown with cream text in Gmail. Gmail puts
 * <u></u> just before the body, which is what `u + .m-body` finds; Gmail has no
 * dark-mode media query, so this applies in Gmail's light mode too.
 */
const GMAIL_DARK = [
  "u + .m-body .m-gi{background-image:none !important;}",
  `u + .m-body .m-bg-banner,u + .m-body .m-bg-thanks,u + .m-body .m-bg-btn,u + .m-body .m-bg-step{background-color:${COLOURS.brown} !important;}`,
  `u + .m-body .m-bg-btn a,u + .m-body .m-bg-step,u + .m-body .m-banner-label{color:${COLOURS.cream} !important;}`,
].join("");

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

/** Colour classes Outlook's dark-mode rules restore, by colour. */
const COLOUR_CLASS: Record<string, string> = {
  [COLOURS.ink]: "m-ink",
  [COLOURS.body]: "m-body",
  [COLOURS.soft]: "m-soft",
};

/**
 * **bold** and line breaks to HTML, everything else escaped. Bold text always
 * carries its colour and class, so Outlook's dark mode can't recolour it alone.
 */
export function inlineHtml(text: string, boldColour: string = COLOURS.ink): string {
  return text
    .split("**")
    .map((part, i) => {
      const safe = escapeHtml(part).replace(/\n/g, "<br>");
      if (i % 2 === 0) return safe;
      return `<strong class="${COLOUR_CLASS[boldColour] ?? "m-ink"}" style="font-weight:700;color:${boldColour};">${safe}</strong>`;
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
  const cls = tone === "small" ? "m-soft" : tone === "lead" ? "m-ink" : "m-body";
  return `<p class="${cls}" style="${P_BASE}${size}${italic}">${inlineHtml(b.text, tone === "body" ? COLOURS.body : COLOURS.ink)}</p>`;
}

function steps(b: Extract<Block, { kind: "steps" }>, gap: number): string {
  const text = b.small
    ? `font-size:12px;line-height:1.5;color:${COLOURS.soft};`
    : `font-size:15px;line-height:1.55;color:${COLOURS.body};`;
  const cls = b.small ? "m-soft" : "m-body";
  const rows = b.items
    .map((item, i) => {
      const pad = i === 0 ? 0 : gap;
      return (
        `<tr>` +
        `<td width="26" valign="top" style="width:26px;padding-top:${pad}px;">` +
        `<div class="m-bg-step m-gi m-ink" style="width:26px;height:26px;line-height:26px;border-radius:999px;${bg(COLOURS.buttonSolid, STEP_GRADIENT)}text-align:center;font-family:${FONT};font-size:12px;font-weight:700;color:${COLOURS.ink};">${i + 1}</div>` +
        `</td>` +
        `<td valign="top" style="padding-top:${pad}px;padding-left:12px;">` +
        `<p class="${cls}" style="${P_BASE}${text}">${inlineHtml(item, COLOURS.ink)}</p>` +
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
      `<td align="center" bgcolor="${COLOURS.white}" class="m-bg-white m-gi" style="border:2px solid ${COLOURS.outline};border-radius:999px;${bg(COLOURS.white, flat(COLOURS.white))}">` +
      `<a href="${href}" class="m-out" style="display:inline-block;padding:11px 24px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:${COLOURS.outlineText};text-decoration:none;border-radius:999px;">${label}</a>` +
      `</td></tr></table>`
    );
  }
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td align="center" bgcolor="${COLOURS.buttonSolid}" class="m-bg-btn m-gi" style="border-radius:999px;${bg(COLOURS.buttonSolid, BUTTON_GRADIENT)}">` +
    `<a href="${href}" class="m-ink" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:${COLOURS.ink};text-decoration:none;border-radius:999px;">${label}</a>` +
    `</td></tr></table>`
  );
}

function blockHtml(b: Block, inCard: boolean): string {
  switch (b.kind) {
    case "heading":
      return `<h1 class="m-ink" style="${P_BASE}font-size:24px;line-height:1.2;font-weight:700;color:${COLOURS.ink};">${inlineHtml(b.text)}</h1>`;
    case "p":
      return paragraph(b);
    case "steps":
      return steps(b, inCard ? 8 : 13);
    case "button":
      return button(b);
    case "card":
      return (
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
        `<td bgcolor="${COLOURS.card}" class="m-bg-card m-gi" style="padding:16px 18px;border-radius:18px;${bg(COLOURS.card, CARD_GRADIENT)}">` +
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
  const bannerClass = e.banner.variant === "thanks" ? "m-bg-thanks" : "m-bg-banner";
  const label = e.banner.label
    ? `<td align="right" valign="middle" class="m-ink m-banner-label" style="font-family:${FONT};font-size:13px;font-weight:700;line-height:1.3;color:${COLOURS.ink};">${escapeHtml(e.banner.label)}</td>`
    : "";
  const footerParts = [
    ...(e.footer.lead ? [inlineHtml(e.footer.lead, COLOURS.soft)] : []),
    ...e.footer.links.map(
      (l) => `<a href="${escapeHtml(l.href)}" class="m-link" style="color:${COLOURS.link};text-decoration:underline;">${escapeHtml(l.label)}</a>`,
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
    `<meta name="color-scheme" content="light only">`,
    `<meta name="supported-color-schemes" content="light only">`,
    `<title>${escapeHtml(e.subject)}</title>`,
    `<style>:root{color-scheme:light only;supported-color-schemes:light only;}@media only screen and (max-width:480px){.mandi-pad{padding-left:20px !important;padding-right:20px !important;}.mandi-outer{padding:12px 8px !important;}}</style>`,
    // Separate blocks: a client that rejects one selector drops only its own block.
    `<style>${OUTLOOK_DARK}</style>`,
    `<style>${GMAIL_DARK}</style>`,
    `</head>`,
    `<body class="m-body" style="margin:0;padding:0;${bg(COLOURS.white, flat(COLOURS.white))}">`,
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${COLOURS.white};">${escapeHtml(e.preheader)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOURS.white}" class="m-bg-white m-gi" style="${bg(COLOURS.white, flat(COLOURS.white))}">`,
    `<tr><td align="center" class="mandi-outer" style="padding:24px 12px;">`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border:1px solid ${COLOURS.line};border-radius:22px;border-collapse:separate;${bg(COLOURS.white, flat(COLOURS.white))}" class="m-bg-white m-gi">`,
    // Banner
    `<tr><td class="mandi-pad ${bannerClass} m-gi" bgcolor="${bannerSolid}" style="padding:22px 30px;border-radius:21px 21px 0 0;${bg(bannerSolid, `${SUN},${bannerGradient}`)}">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`,
    // The logo sits on a cream rounded badge, so it reads on any background.
    `<td valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>`,
    `<td bgcolor="${COLOURS.badge}" class="m-bg-badge m-gi" style="padding:6px 9px;border-radius:12px;${bg(COLOURS.badge, flat(COLOURS.badge))}">`,
    `<img src="${escapeHtml(e.logo.src)}" width="84" height="37" alt="${escapeHtml(e.logo.alt)}" class="m-ink" style="display:block;width:84px;height:auto;border:0;outline:none;text-decoration:none;font-family:${FONT};font-size:16px;font-weight:700;color:${COLOURS.ink};">`,
    `</td></tr></table></td>`,
    label,
    `</tr></table>`,
    `</td></tr>`,
    // Body
    `<tr><td class="mandi-pad m-bg-white m-gi" bgcolor="${COLOURS.white}" style="padding:26px 30px;${bg(COLOURS.white, flat(COLOURS.white))}">`,
    stack(e.blocks, 13, false),
    `</td></tr>`,
    // Footer
    `<tr><td class="mandi-pad m-bg-foot m-gi" bgcolor="${COLOURS.footer}" style="padding:16px 30px;border-top:1px solid ${COLOURS.line};border-radius:0 0 21px 21px;${bg(COLOURS.footer, flat(COLOURS.footer))}">`,
    `<p class="m-soft" style="${P_BASE}font-size:12px;line-height:1.5;color:${COLOURS.soft};">${footer}</p>`,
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
