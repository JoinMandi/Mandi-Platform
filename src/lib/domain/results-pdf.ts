/**
 * The emailed results PDF, as content: four pages in her chosen language.
 * Pure, no I/O. The server draws it (src/server/pdf/results-pdf.ts).
 *
 * 1. Her blanket, MenoScore and three hardest areas.
 * 2. Her doctor summary: what she reported, for any doctor.
 * 3. Guidance: before you go, what to say, questions you can ask.
 * 4. Guidance: what your doctor may ask, and if it does not feel right.
 *
 * Every string comes from public/locales (`pdf.*`, the questionnaire and the
 * roadmap), so the PDF is in the language she picked.
 */
import { answerText, extremelyAnswers } from "./answers";
import type { AttemptPolicy } from "./attempt-limit";
import type { Translate } from "./locale-text";
import { questions, type Question } from "./questions";
import { buildQuilt, QUILT_COLS } from "./quilt";
import { hardestAreas, symptomName } from "./results";
import { calculateScore, domainScores } from "./scoring";

export interface PdfPatch {
  ground: string;
  ink: string;
  weave: string;
}

export interface PdfSection {
  heading: string;
  items: string[];
}

export interface PdfSymptomGroup {
  area: string;
  items: { symptom: string; rating: string }[];
}

export interface ResultsPdfModel {
  lang: string;
  title: string;
  footer: string;
  blanket: {
    eyebrow: string;
    title: string;
    cols: number;
    patches: PdfPatch[];
    scoreLabel: string;
    score: number;
    outOf: string;
    band: string;
    notDiagnosis: string;
    areasTitle: string;
    areas: { name: string; percent: number }[];
    caption: string;
  };
  doctor: {
    eyebrow: string;
    title: string;
    intro: string;
    facts: { label: string; value: string }[];
    symptomsTitle: string;
    groups: PdfSymptomGroup[];
    none: string;
    note: string;
  };
  guidance: {
    eyebrow: string;
    title: string;
    intro: string;
    sections: PdfSection[];
  };
  doctorAsks: {
    eyebrow: string;
    title: string;
    sections: PdfSection[];
    callout: { heading: string; body: string };
    crisis: string;
  };
}

/** Symptoms rated "quite a bit" or "extremely" go on the doctor summary. */
const DOCTOR_MIN_RATING = 2;

function visibleQuestions(answers: Record<number, unknown>): Question[] {
  return questions.filter((q) => !q.skipCondition || !q.skipCondition(answers));
}

function list(t: Translate, prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => t(`${prefix}${i + 1}`));
}

export function buildResultsPdfModel(
  answers: Record<number, unknown>,
  t: Translate,
  opts: { lang: string; date: string },
): ResultsPdfModel {
  const score = calculateScore(answers);
  const visible = visibleQuestions(answers);
  const patches = buildQuilt(visible, answers).map((p) => ({ ground: p.ground, ink: p.ink, weave: p.weave }));
  const areaName = (domain: string) => t(`questionnaire.domain.${domain}.title`);
  const areas = hardestAreas(answers).map((d) => ({ name: areaName(d.domain), percent: d.percent }));

  const facts: { label: string; value: string }[] = [];
  if (typeof answers[1] === "number") facts.push({ label: t("pdf.doctor.age"), value: String(answers[1]) });
  const periods = answerText(questions.find((q) => q.id === 4)!, answers[4], t);
  if (periods !== "—") facts.push({ label: t("pdf.doctor.periods"), value: periods });
  facts.push({
    label: t("pdf.doctor.score"),
    value: `${score.menoScore} / 100 · ${t(`roadmap.band.${score.scoreBand}.label`)}`,
  });
  if (areas.length > 0) {
    facts.push({ label: t("pdf.doctor.areas"), value: areas.map((a) => `${a.name} ${a.percent}%`).join(", ") });
  }
  const extremely = extremelyAnswers(answers).map((q) => symptomName(t(`questionnaire.${q.textKey}`)));
  if (extremely.length > 0) facts.push({ label: t("pdf.doctor.extremely"), value: extremely.join(", ") });

  // Every scored area, hardest first, with the symptoms that weigh most.
  const groups: PdfSymptomGroup[] = domainScores(answers)
    .map((d) => ({
      area: areaName(d.domain),
      items: visible
        .filter(
          (q) =>
            q.domain === d.domain &&
            q.type.startsWith("scale") &&
            typeof answers[q.id] === "number" &&
            (answers[q.id] as number) >= DOCTOR_MIN_RATING,
        )
        .map((q) => ({
          symptom: symptomName(t(`questionnaire.${q.textKey}`)),
          rating: t(`questionnaire.scale.${answers[q.id] as number}`),
        })),
    }))
    .filter((g) => g.items.length > 0);

  return {
    lang: opts.lang,
    title: t("pdf.title"),
    footer: t("pdf.footer", { date: opts.date }),
    blanket: {
      eyebrow: t("pdf.blanket.eyebrow"),
      title: t("pdf.blanket.title"),
      cols: QUILT_COLS,
      patches,
      scoreLabel: t("roadmap.menoScore"),
      score: score.menoScore,
      outOf: t("roadmap.outOf"),
      band: t(`roadmap.band.${score.scoreBand}.label`),
      notDiagnosis: t("pdf.blanket.notDiagnosis"),
      areasTitle: t("roadmap.topTitle"),
      areas,
      caption: t("pdf.blanket.caption"),
    },
    doctor: {
      eyebrow: t("pdf.doctor.eyebrow"),
      title: t("pdf.doctor.title"),
      intro: t("pdf.doctor.intro", { date: opts.date }),
      facts,
      symptomsTitle: t("pdf.doctor.symptomsTitle"),
      groups,
      none: t("pdf.doctor.none"),
      note: t("pdf.doctor.note"),
    },
    guidance: {
      eyebrow: t("pdf.guidance.eyebrow"),
      title: t("pdf.guidance.title"),
      intro: t("pdf.guidance.intro"),
      sections: [
        { heading: t("pdf.guidance.bringTitle"), items: list(t, "pdf.guidance.bring", 4) },
        { heading: t("pdf.guidance.sayTitle"), items: list(t, "pdf.guidance.say", 3) },
        { heading: t("pdf.guidance.askTitle"), items: list(t, "pdf.guidance.ask", 5) },
      ],
    },
    doctorAsks: {
      eyebrow: t("pdf.asks.eyebrow"),
      title: t("pdf.asks.title"),
      sections: [
        { heading: t("pdf.asks.mayAskTitle"), items: list(t, "pdf.asks.mayAsk", 5) },
        { heading: t("pdf.asks.afterTitle"), items: list(t, "pdf.asks.after", 3) },
      ],
      callout: { heading: t("pdf.asks.notRightTitle"), body: t("pdf.asks.notRightBody") },
      crisis: t("pdf.crisis"),
    },
  };
}

/**
 * Fixed sample answers for the admin test send of the results email: no real
 * person's data. Every scale question is answered, a few "Extremely", so all
 * four pages have something on them.
 */
export function sampleResultsAnswers(): Record<number, unknown> {
  const out: Record<number, unknown> = { 1: 51, 4: "becoming-irregular" };
  for (const q of questions) if (q.type === "scale") out[q.id] = 1;
  return { ...out, 18: 3, 19: 3, 20: 2, 6: 3, 12: 2 };
}

/** The date printed on the PDF, in her language, in South African time. */
export function resultsPdfDate(lang: string, now: Date): string {
  return new Intl.DateTimeFormat(lang === "af" ? "af-ZA" : "en-ZA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(now);
}

/** The attachment's file name: as the email's banner says. */
export function resultsPdfFilename(lang: string): string {
  return lang === "af" ? "My-Mandi-uitslae.pdf" : "My-Mandi-results.pdf";
}

/** "Download it here too", per IP address: 20 PDFs per 15 minutes. */
export const RESULTS_PDF_DOWNLOAD_POLICY: AttemptPolicy = { max: 20, windowMs: 15 * 60_000 };

/** Her answers and language are well under 4 KB; anything over this is refused. */
export const RESULTS_PDF_MAX_BYTES = 16 * 1024;
