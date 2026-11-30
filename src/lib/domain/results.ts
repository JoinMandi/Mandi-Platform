/**
 * Her results after the questionnaire: the three hardest areas, the symptoms
 * she answered "extremely" in each (one article link per symptom), and the
 * checks on answers a browser sends for the emailed PDF. Pure, no I/O.
 */
import { measurementInRange } from "./answers";
import { questions, type Question } from "./questions";
import { domainScores, type DomainScore } from "./scoring";

/** Scale answers: 0 not at all, 1 a little, 2 quite a bit, 3 extremely. */
export const EXTREMELY = 3;

/** Q17 (self-harm) never gets an article link: the safety card covers it. */
const NO_ARTICLE = new Set([17]);

const SCALE_TYPES = new Set<Question["type"]>(["scale", "scale-optional"]);

/** Her three hardest areas, highest first; areas she scored nothing in are left out. */
export function hardestAreas(answers: Record<number, unknown>): DomainScore[] {
  return domainScores(answers)
    .filter((d) => d.total > 0)
    .slice(0, 3);
}

/** Scale questions in an area that she answered "extremely", in question order. */
export function extremeSymptoms(answers: Record<number, unknown>, domain: string): Question[] {
  return questions.filter(
    (q) =>
      q.domain === domain &&
      SCALE_TYPES.has(q.type) &&
      !NO_ARTICLE.has(q.id) &&
      answers[q.id] === EXTREMELY,
  );
}

/** Where the article for a symptom will live. A placeholder page until it is written. */
export function articlePath(questionId: number): string {
  return `/articles/q${questionId}`;
}

/** The question id in an article path segment ("q18" → 18), or null. */
export function articleQuestionId(segment: string): number | null {
  const match = /^q(\d{1,2})$/.exec(segment);
  if (!match) return null;
  const id = Number(match[1]);
  const q = questions.find((x) => x.id === id);
  return q && SCALE_TYPES.has(q.type) && !NO_ARTICLE.has(id) ? id : null;
}

/**
 * The symptom's short name: the question text up to its first comma
 * ("Hot flushes, sudden waves of heat…" → "Hot flushes"). Placeholder
 * article titles use it until the articles are written.
 */
export function symptomName(questionText: string): string {
  const head = questionText.split(/[,，]/)[0]?.trim() ?? "";
  return head || questionText.trim();
}

const MAX_TEXT = 40;

function cleanAnswer(q: Question, value: unknown): unknown {
  switch (q.type) {
    case "scale":
      return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 3 ? value : undefined;
    case "scale-optional":
      if (value === "__na__") return value;
      return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 3 ? value : undefined;
    case "number":
      return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 130 ? Math.round(value) : undefined;
    case "measurement": {
      if (!value || typeof value !== "object") return undefined;
      const m = value as { value?: unknown; unit?: unknown };
      const units = (q.units ?? []).map((u) => u.value);
      return typeof m.value === "number" && Number.isFinite(m.value) && m.value > 0 && m.value < 1000 &&
        typeof m.unit === "string" && units.includes(m.unit) && measurementInRange(q.id, m)
        ? { value: m.value, unit: m.unit }
        : undefined;
    }
    case "multi-select": {
      if (!Array.isArray(value)) return undefined;
      const allowed = new Set((q.options ?? []).map((o) => o.value));
      const picked = value.filter((v): v is string => typeof v === "string" && allowed.has(v));
      return picked.length > 0 ? Array.from(new Set(picked)) : undefined;
    }
    default: {
      // select, multiple-choice, yes-no, yes-no-notsure: one short code.
      if (typeof value !== "string" || value.length === 0 || value.length > MAX_TEXT) return undefined;
      const allowed = (q.options ?? []).map((o) => o.value);
      if (allowed.length > 0) return allowed.includes(value) ? value : undefined;
      return /^[A-Za-z0-9_-]+$/.test(value) ? value : undefined;
    }
  }
}

/**
 * Answers sent from her browser (they live on her device), checked against
 * the questionnaire: unknown questions and values that don't fit a question
 * are dropped. Null when nothing usable is left or no scale question was
 * answered, so a PDF is never built from an empty or made-up blanket.
 */
export function sanitiseAnswers(raw: unknown): Record<number, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const out: Record<number, unknown> = {};
  let scaleAnswers = 0;
  for (const q of questions) {
    const value = cleanAnswer(q, input[String(q.id)]);
    if (value === undefined) continue;
    out[q.id] = value;
    if (q.type === "scale" && typeof value === "number") scaleAnswers++;
  }
  return scaleAnswers > 0 ? out : null;
}

/** At most this many results emails per visitor in a day (counted by her C6 rows). */
export const RESULTS_EMAILS_PER_DAY = 3;
