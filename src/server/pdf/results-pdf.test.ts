import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import en from "../../../public/locales/en/common.json";
import af from "../../../public/locales/af/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import { translator } from "@/lib/domain/locale-text";
import { questions } from "@/lib/domain/questions";
import { buildResultsPdfModel } from "@/lib/domain/results-pdf";
import { pdfSafe, renderResultsPdf } from "./results-pdf";

function answers(level: number): Record<number, unknown> {
  const out: Record<number, unknown> = { 1: 49, 4: "stopped-less-2-years" };
  for (const q of questions) if (q.type === "scale") out[q.id] = level;
  return out;
}

describe("results PDF", () => {
  it.each([
    ["en", en],
    ["af", af],
    ["zu", zu],
    ["xh", xh],
  ] as const)("is four A4 pages in %s, even when every symptom is extreme", async (lang, tree) => {
    const t = translator(tree, en);
    for (const level of [0, 3]) {
      const bytes = await renderResultsPdf(buildResultsPdfModel(answers(level), t, { lang, date: "30 November 2026" }));
      expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(4);
      expect(Math.round(doc.getPage(0).getWidth())).toBe(595);
      expect(bytes.length).toBeLessThan(200_000);
    }
  });

  it("keeps Afrikaans letters and replaces what Helvetica can't draw", () => {
    expect(pdfSafe("Môre, ê, ë, ô · “ja” – R1 200")).toBe("Môre, ê, ë, ô · “ja” – R1 200");
    expect(pdfSafe("ŋ ≥ 2 → ✓")).toBe("? >= 2 -> ?");
    expect(pdfSafe("ā")).toBe("a");
  });
});
