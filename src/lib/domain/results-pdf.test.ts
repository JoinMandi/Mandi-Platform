import { describe, expect, it } from "vitest";
import en from "../../../public/locales/en/common.json";
import af from "../../../public/locales/af/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import { translator, lookupKey } from "./locale-text";
import { questions } from "./questions";
import { buildResultsPdfModel, resultsPdfFilename, type ResultsPdfModel } from "./results-pdf";

function answers(): Record<number, unknown> {
  const out: Record<number, unknown> = { 1: 51, 4: "becoming-irregular" };
  for (const q of questions) if (q.type === "scale") out[q.id] = 0;
  return { ...out, 18: 3, 19: 3, 20: 2, 6: 3, 12: 1 };
}

/** Every string in the model, so tests can check none is a missing key. */
function strings(m: ResultsPdfModel): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(m);
  return out;
}

describe("results PDF content", () => {
  const model = (lang: "en" | "af" | "zu" | "xh") =>
    buildResultsPdfModel(answers(), translator({ en, af, zu, xh }[lang], en), { lang, date: "30 November 2026" });

  it("has her blanket, score and hardest areas on page 1", () => {
    const m = model("en");
    expect(m.blanket.patches.length).toBeGreaterThan(40);
    expect(m.blanket.score).toBeGreaterThan(0);
    expect(m.blanket.areas.map((a) => a.name)).toEqual([
      en.questionnaire.domain["nervous-system"].title,
      en.questionnaire.domain["mind-cognition"].title,
      en.questionnaire.domain.mood.title,
    ]);
  });

  it("lists what weighs most for the doctor, with her ratings", () => {
    const m = model("en");
    const items = m.doctor.groups.flatMap((g) => g.items);
    expect(items).toContainEqual({ symptom: "Hot flushes", rating: "Extremely" });
    expect(items).toContainEqual({ symptom: "Sleep problems", rating: "Quite a bit" });
    // "A little" stays off the summary.
    expect(items.some((i) => i.symptom.startsWith("Feeling anxious"))).toBe(false);
    expect(m.doctor.facts.map((f) => f.label)).toEqual([
      "Age",
      "Periods",
      "MenoScore",
      "Hardest areas",
      "What I said “Extremely” to",
    ]);
  });

  it("lists what she said extremely to, under her score and hardest areas", () => {
    const facts = model("en").doctor.facts;
    const extremely = facts.find((f) => f.label === en.pdf.doctor.extremely)!;
    expect(extremely.value).toBe("Difficulty concentrating, Hot flushes, Night sweats");
    expect(facts.indexOf(extremely)).toBeGreaterThan(facts.findIndex((f) => f.label === "Hardest areas"));
    expect(model("af").doctor.facts.map((f) => f.label)).toContain(af.pdf.doctor.extremely);
  });

  it("leaves the extremely line off when she said extremely to nothing", () => {
    const calm: Record<number, unknown> = { 1: 51 };
    for (const q of questions) if (q.type === "scale") calm[q.id] = 1;
    const m = buildResultsPdfModel(calm, translator(en, en), { lang: "en", date: "30 November 2026" });
    expect(m.doctor.facts.map((f) => f.label)).not.toContain(en.pdf.doctor.extremely);
  });

  it.each(["en", "af", "zu", "xh"] as const)("in %s, her periods answer is the option text, not its code", (lang) => {
    const periods = model(lang).doctor.facts[1];
    expect(periods.value).toBe({ en, af, zu, xh }[lang].questionnaire.q4.becomingIrregular);
    expect(periods.value).not.toBe("becoming-irregular");
  });

  it.each(["en", "af", "zu", "xh"] as const)("in %s, every string is a real translation", (lang) => {
    const m = model(lang);
    for (const s of strings(m)) {
      expect(s, s).not.toMatch(/^(pdf|roadmap|questionnaire)\./);
      expect(s, s).not.toMatch(/\{\{/);
    }
  });

  it("is in the language she picked", () => {
    expect(model("af").doctor.title).toBe("Opsomming vir my dokter");
    expect(model("zu").blanket.title).toBe("Ingubo yami kaMandi");
    expect(model("xh").guidance.title).toBe("Incoko yam nogqirha wam");
  });

  it("every pdf key exists in all four languages", () => {
    const keys: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (typeof node === "string") keys.push(path);
      else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
    };
    walk((en as Record<string, unknown>).pdf, "pdf");
    for (const tree of [af, zu, xh]) for (const key of keys) expect(lookupKey(tree, key), key).not.toBe("");
  });

  it("names the attachment as the email's banner does", () => {
    expect(resultsPdfFilename("af")).toBe("My-Mandi-uitslae.pdf");
    expect(resultsPdfFilename("en")).toBe("My-Mandi-results.pdf");
    expect(resultsPdfFilename("zu")).toBe("My-Mandi-results.pdf");
  });
});

describe("translator", () => {
  it("falls back to English and fills {{vars}}", () => {
    const t = translator({ a: { b: "Hallo {{name}}" } }, { a: { b: "Hello", c: "Only English" } });
    expect(t("a.b", { name: "Mandi" })).toBe("Hallo Mandi");
    expect(t("a.c")).toBe("Only English");
    expect(t("a.missing")).toBe("a.missing");
  });
});
