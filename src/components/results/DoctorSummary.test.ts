import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import en from "../../../public/locales/en/common.json";
import af from "../../../public/locales/af/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import { questions } from "@/lib/domain/questions";
import DoctorSummary from "./DoctorSummary";
import GuidancePage from "@/app/summary/guidance/page";
import { lookupKey } from "@/lib/domain/locale-text";

// tsconfig keeps JSX as "preserve", so Vitest compiles .tsx to React.createElement.
vi.stubGlobal("React", React);

const LOCALES = { en, af, zu, xh } as const;

function answers(): Record<number, unknown> {
  const out: Record<number, unknown> = {
    1: 51,
    2: { value: 165, unit: "cm" },
    3: { value: 70, unit: "kg" },
    4: "still-regular",
    5: "not-sure",
    49: "B",
    50: "A",
    51: "C",
    52: "D",
    53: "not-sure",
    54: ["cancer", "not-sure"],
    55: "E",
    56: "other",
  };
  for (const q of questions) if (q.type === "scale") out[q.id] = 0;
  return { ...out, 18: 3, 19: 3, 6: 3 };
}

const render = () =>
  renderToStaticMarkup(
    createElement(DoctorSummary, {
      answers: answers(),
      previousAnswers: null,
      score: { menoScore: 40, scoreBand: "moderate" },
      date: "30 November 2026",
    }),
  );

const decode = (html: string) =>
  html.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

/** The text of each answer in "What I shared". */
const answerTexts = (html: string) =>
  Array.from(html.matchAll(/<dd[^>]*>([^<]*)<\/dd>/g)).map((m) => decode(m[1]));

describe("/summary doctor summary", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it.each(["en", "af", "zu", "xh"] as const)("in %s, shows every answer as her option text, never a code", async (lang) => {
    await i18n.changeLanguage(lang);
    const html = render();
    const shown = answerTexts(html);
    const q = LOCALES[lang].questionnaire;
    for (const code of ["still-regular", "not-sure", "B", "A", "C", "D", "E", "other", "cancer"]) {
      expect(shown, code).not.toContain(code);
    }
    expect(shown).toContain(q.q4.stillRegular);
    expect(shown).toContain(q.notSure);
    expect(shown).toContain(q.q49.b);
    expect(shown).toContain(`${q.q54.cancer}, ${q.q54.notSure}`);
    expect(shown).toContain(q.q55.e);
    expect(shown).toContain(q.q56.other);
    expect(shown).toContain(q.scale["3"]);
  });

  it("lists what she said extremely to, under her score and hardest areas", () => {
    const html = render();
    const line = decode(html.match(/<p data-testid="extremely">(.*?)<\/p>/)?.[1] ?? "").replace(/<[^>]+>/g, "");
    expect(line).toBe(`${en.pdf.doctor.extremely}: Difficulty concentrating, Hot flushes, Night sweats`);
    expect(html.indexOf('data-testid="extremely"')).toBeGreaterThan(html.indexOf("Hardest areas"));
  });

  it("holds the doctor summary and all answers, not the conversation guide", () => {
    const html = render();
    expect(html).toContain("Summary for my doctor");
    expect(html).toContain("What I shared");
    expect(html).not.toContain("My conversation with my doctor");
  });
});

describe("/summary/guidance", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("holds only the conversation guide, with its own print", () => {
    const html = renderToStaticMarkup(createElement(GuidancePage));
    expect(html).toContain("My conversation with my doctor");
    expect(html).toContain(">Print<");
    expect(html).not.toContain("Summary for my doctor");
    expect(html).not.toContain("What I shared");
  });

  it("is in her language", async () => {
    await i18n.changeLanguage("af");
    const html = decode(renderToStaticMarkup(createElement(GuidancePage)));
    expect(html).toContain(af.pdf.guidance.title);
    expect(html).toContain(af.summary.printGuidance);
    expect(html).toContain(af.pdf.asks.notRightTitle);
  });
});

/** Visible text runs, without tags. */
const textRuns = (html: string) =>
  decode(html)
    .split(/<[^>]+>/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Every English string these pages draw on, from the keys they use. */
const ENGLISH = [
  ...Object.entries(en.summary)
    .filter(([k]) => k !== "_status" && k !== "brandLine")
    .map(([, v]) => v),
  en.pdf.blanket.title,
  en.pdf.blanket.notDiagnosis,
  en.pdf.blanket.caption,
  en.pdf.doctor.title,
  en.pdf.doctor.areas,
  en.pdf.guidance.title,
  en.pdf.guidance.intro,
  en.pdf.guidance.bring1,
  en.pdf.asks.notRightBody,
  en.roadmap.topTitle,
];

describe("/summary and /summary/guidance copy", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("in Afrikaans, no English is left on either page", async () => {
    await i18n.changeLanguage("af");
    const runs = [...textRuns(render()), ...textRuns(renderToStaticMarkup(createElement(GuidancePage)))];
    for (const english of ENGLISH) {
      for (const run of runs) expect(run, english).not.toContain(english);
    }
    for (const run of runs) expect(run).not.toMatch(/^(summary|pdf|roadmap|questionnaire)\./);
  });

  it.each(["af", "zu", "xh"] as const)("every summary key exists in %s and is marked for the translator", (lang) => {
    for (const key of Object.keys(en.summary)) {
      expect(lookupKey(LOCALES[lang], `summary.${key}`), key).not.toBe("");
    }
    expect(LOCALES[lang].summary._status).toMatch(/^MACHINE-DRAFTED: waiting for the translator/);
  });

  it("headings are Montserrat bold, as on the other v4 screens", () => {
    for (const html of [render(), renderToStaticMarkup(createElement(GuidancePage))]) {
      const headings = Array.from(html.matchAll(/<h[1-3][^>]*class="([^"]*)"/g)).map((m) => m[1]);
      expect(headings.length).toBeGreaterThan(1);
      for (const cls of headings) {
        expect(cls).toContain("font-sans");
        expect(cls).toContain("font-bold");
        expect(cls).not.toContain("font-display");
      }
    }
  });
});
