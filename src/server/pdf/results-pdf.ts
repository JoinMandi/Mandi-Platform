/**
 * Draws the results PDF (four A4 pages) from its content model. Server only;
 * no I/O. Built in memory and handed to the outbox as an attachment, never
 * written to disk or logged.
 *
 * Helvetica (a PDF standard font) keeps the file small and needs no font
 * file. It covers English, Afrikaans (ê, ë, ô…), isiZulu and isiXhosa; any
 * character it can't draw is replaced rather than failing the whole PDF.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { PdfSection, ResultsPdfModel } from "@/lib/domain/results-pdf";

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const WIDTH = A4[0] - MARGIN * 2;

function hex(value: string): RGB {
  const v = value.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const INK = hex("#2C1810");
const SOFT = hex("#6B4A3A");
const TERRA = hex("#A83A20");
const CREAM = hex("#FDF6EC");
const CREAM_DEEP = hex("#F4E3C4");
const GOLD = hex("#F5A623");

/** Characters Helvetica's WinAnsi encoding has beyond Latin-1. */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Keeps what Helvetica can draw; anything else becomes a close ASCII stand-in. */
export function pdfSafe(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (ch === "\n" || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(ch)) {
      out += ch;
    } else if (ch === "≥") out += ">=";
    else if (ch === "≤") out += "<=";
    else if (ch === "→") out += "->";
    else if (ch === " " || ch === " ") out += " ";
    else {
      const stripped = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      out += /^[\x20-\x7e]$/.test(stripped) ? stripped : "?";
    }
  }
  return out;
}

class Writer {
  page!: PDFPage;
  y = 0;

  constructor(
    private doc: PDFDocument,
    private regular: PDFFont,
    private bold: PDFFont,
    private footer: string,
  ) {}

  newPage() {
    this.page = this.doc.addPage(A4);
    this.page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: CREAM });
    this.page.drawRectangle({ x: 0, y: A4[1] - 10, width: A4[0], height: 10, color: GOLD });
    this.page.drawText("Mandi", { x: MARGIN, y: A4[1] - 44, size: 16, font: this.bold, color: TERRA });
    this.page.drawText(pdfSafe(this.footer), { x: MARGIN, y: 30, size: 8, font: this.regular, color: SOFT });
    this.y = A4[1] - 84;
  }

  /** Wrapped text; returns nothing, moves `y` down. */
  text(value: string, opts: { size?: number; bold?: boolean; color?: RGB; x?: number; width?: number; gap?: number } = {}) {
    const size = opts.size ?? 11;
    const font = opts.bold ? this.bold : this.regular;
    const x = opts.x ?? MARGIN;
    const width = opts.width ?? WIDTH - (x - MARGIN);
    const lineHeight = size * 1.35;
    for (const paragraph of pdfSafe(value).split("\n")) {
      for (const line of wrap(paragraph, font, size, width)) {
        if (this.y < MARGIN + lineHeight) this.newPage();
        // `y` is the top of the line: the baseline sits one cap height below.
        this.page.drawText(line, { x, y: this.y - size * 0.8, size, font, color: opts.color ?? INK });
        this.y -= lineHeight;
      }
    }
    this.y -= opts.gap ?? 4;
  }

  /** Height `value` would take as wrapped text, without drawing it. */
  measure(value: string, opts: { size: number; bold?: boolean; width?: number; gap?: number }): number {
    const font = opts.bold ? this.bold : this.regular;
    const lines = pdfSafe(value)
      .split("\n")
      .reduce((n, p) => n + wrap(p, font, opts.size, opts.width ?? WIDTH).length, 0);
    return lines * opts.size * 1.35 + (opts.gap ?? 4);
  }

  eyebrow(value: string) {
    this.text(value.toUpperCase(), { size: 9, bold: true, color: TERRA, gap: 2 });
  }

  title(value: string) {
    this.text(value, { size: 24, bold: true, gap: 10 });
  }

  bullets(items: string[]) {
    for (const item of items) {
      if (this.y < MARGIN + 16) this.newPage();
      this.page.drawCircle({ x: MARGIN + 4, y: this.y - 5, size: 2.6, color: TERRA });
      this.text(item, { x: MARGIN + 14, size: 11, gap: 3 });
    }
    this.y -= 6;
  }

  section(s: PdfSection) {
    this.text(s.heading, { size: 14, bold: true, gap: 6 });
    this.bullets(s.items);
  }

  space(n: number) {
    this.y -= n;
  }
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawBlanket(w: Writer, m: ResultsPdfModel["blanket"], x: number, top: number, size: number) {
  const gap = 2;
  const cell = (size - gap * (m.cols - 1)) / m.cols;
  m.patches.forEach((p, i) => {
    const col = i % m.cols;
    const row = Math.floor(i / m.cols);
    const px = x + col * (cell + gap);
    const py = top - (row + 1) * cell - row * gap;
    w.page.drawRectangle({ x: px, y: py, width: cell, height: cell, color: hex(p.ground) });
    const ink = hex(p.ink);
    const c = cell / 2;
    switch (p.weave) {
      case "floral":
        w.page.drawCircle({ x: px + c, y: py + c, size: cell * 0.22, color: ink });
        break;
      case "lace":
        w.page.drawCircle({ x: px + c, y: py + c, size: cell * 0.3, borderColor: ink, borderWidth: 1 });
        break;
      case "shweshwe":
        for (const [dx, dy] of [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]]) {
          w.page.drawCircle({ x: px + cell * dx, y: py + cell * dy, size: cell * 0.07, color: ink });
        }
        break;
      case "woven":
        for (const f of [0.3, 0.5, 0.7]) {
          w.page.drawLine({ start: { x: px + 2, y: py + cell * f }, end: { x: px + cell - 2, y: py + cell * f }, thickness: 1, color: ink });
        }
        break;
      default:
        w.page.drawSvgPath(`M ${c} 3 L ${cell - 3} ${c} L ${c} ${cell - 3} L 3 ${c} Z`, { x: px, y: py + cell, color: ink });
    }
  });
  const rows = Math.ceil(m.patches.length / m.cols);
  return rows * cell + (rows - 1) * gap;
}

/** The four-page results PDF as bytes. */
export async function renderResultsPdf(m: ResultsPdfModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(m.title));
  doc.setAuthor("Mandi");
  doc.setLanguage(m.lang);
  doc.setProducer("Mandi");
  doc.setCreator("Mandi");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, regular, bold, m.footer);

  // Page 1: her blanket.
  w.newPage();
  w.eyebrow(m.blanket.eyebrow);
  w.title(m.blanket.title);
  const top = w.y;
  const blanketSize = 240;
  const height = drawBlanket(w, m.blanket, MARGIN, top, blanketSize);
  const right = MARGIN + blanketSize + 28;
  const rightWidth = WIDTH - blanketSize - 28;
  w.y = top - 8;
  w.text(m.blanket.scoreLabel.toUpperCase(), { x: right, width: rightWidth, size: 9, bold: true, color: SOFT, gap: 6 });
  w.text(String(m.blanket.score), { x: right, width: rightWidth, size: 44, bold: true, color: TERRA, gap: 0 });
  w.text(m.blanket.outOf, { x: right, width: rightWidth, size: 9, color: SOFT, gap: 6 });
  w.text(m.blanket.band, { x: right, width: rightWidth, size: 13, bold: true, gap: 4 });
  w.text(m.blanket.notDiagnosis, { x: right, width: rightWidth, size: 10, color: SOFT, gap: 14 });
  if (m.blanket.areas.length > 0) {
    w.text(m.blanket.areasTitle, { x: right, width: rightWidth, size: 12, bold: true, gap: 6 });
    for (const area of m.blanket.areas) {
      w.text(`${area.name}  ${area.percent}%`, { x: right, width: rightWidth, size: 11, gap: 2 });
    }
  }
  w.y = Math.min(w.y, top - height) - 24;
  w.text(m.blanket.caption, { size: 10, color: SOFT });

  // Page 2: her doctor summary.
  w.newPage();
  w.eyebrow(m.doctor.eyebrow);
  w.title(m.doctor.title);
  w.text(m.doctor.intro, { size: 10, color: SOFT, gap: 12 });
  // Her facts, then one short paragraph per area, in the largest size that
  // keeps the summary on one page (every symptom "extremely" makes both the
  // extremely line and the list long).
  const facts = m.doctor.facts.map((f) => `${f.label}: ${f.value}`);
  const lines = m.doctor.groups.map((g) => g.items.map((i) => `${i.symptom} (${i.rating})`).join(" · "));
  const room =
    w.y - MARGIN - w.measure(m.doctor.note, { size: 9 }) - 30 - 10 -
    w.measure(m.doctor.symptomsTitle, { size: 14, bold: true, gap: 6 }) -
    (m.doctor.groups.length === 0 ? w.measure(m.doctor.none, { size: 11 }) : 0);
  const sizes = [10, 9, 8, 7, 6];
  const summaryHeight = (z: number) =>
    facts.reduce((h, f) => h + w.measure(f, { size: z + 1, gap: 3 }), 0) +
    m.doctor.groups.reduce(
      (h, g, i) =>
        h + w.measure(g.area, { size: z + 1, bold: true, gap: 1 }) + w.measure(lines[i], { size: z, gap: z * 0.8 }),
      0,
    );
  const size = sizes.find((z) => summaryHeight(z) <= room) ?? 6;
  for (const fact of facts) w.text(fact, { size: size + 1, gap: 3 });
  w.space(10);
  w.text(m.doctor.symptomsTitle, { size: 14, bold: true, gap: 6 });
  if (m.doctor.groups.length === 0) w.text(m.doctor.none, { size: 11 });
  m.doctor.groups.forEach((group, i) => {
    w.text(group.area, { size: size + 1, bold: true, color: TERRA, gap: 1 });
    w.text(lines[i], { size, gap: size * 0.8 });
  });
  w.space(4);
  w.page.drawLine({ start: { x: MARGIN, y: w.y + 6 }, end: { x: MARGIN + WIDTH, y: w.y + 6 }, thickness: 0.6, color: CREAM_DEEP });
  w.space(6);
  w.text(m.doctor.note, { size: 9, color: SOFT });

  // Page 3: guidance for the conversation.
  w.newPage();
  w.eyebrow(m.guidance.eyebrow);
  w.title(m.guidance.title);
  w.text(m.guidance.intro, { size: 11, color: SOFT, gap: 14 });
  m.guidance.sections.forEach((s) => w.section(s));

  // Page 4: what the doctor may ask, and if it doesn't feel right.
  w.newPage();
  w.eyebrow(m.doctorAsks.eyebrow);
  w.title(m.doctorAsks.title);
  m.doctorAsks.sections.forEach((s) => w.section(s));
  w.space(6);
  const boxTop = w.y + 2;
  w.text(m.doctorAsks.callout.heading, { x: MARGIN + 14, size: 12, bold: true, gap: 4 });
  w.text(m.doctorAsks.callout.body, { x: MARGIN + 14, size: 11, gap: 6 });
  w.page.drawRectangle({ x: MARGIN, y: w.y, width: 3, height: boxTop - w.y, color: TERRA });
  w.space(14);
  w.text(m.doctorAsks.crisis, { size: 10, bold: true });

  return doc.save();
}
