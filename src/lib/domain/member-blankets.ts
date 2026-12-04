/**
 * Her blankets in the member area (Stage 8a: TP24b, TP56b). Pure, no I/O.
 *
 * Each blanket is one of her submitted runs. The first is "where you
 * started"; the latest is compared with it.
 *
 * The golden rule (TP24b): a patch is golden when her answer to that question
 * on the latest blanket is lower than on her first. Only rated questions
 * count (0–3). The two sensitive questions (Q16 "not feeling like yourself",
 * Q17 self-harm) never turn golden, as on every blanket since Stage 4.
 */
import { questions, type Question, type QuestionDomain } from "./questions";
import { calculateScore, type ScoreResult } from "./scoring";
import { sastDay, daysBetween } from "./member-dates";

/** One submitted run of hers: answers keyed by question id, and when she finished. */
export interface MemberRun {
  id: string;
  answers: Record<number, unknown>;
  /** ISO timestamp. */
  at: string;
}

const RATED = new Set<Question["type"]>(["scale", "scale-optional"]);
export const SENSITIVE_QUESTION_IDS: ReadonlySet<number> = new Set([16, 17]);

function rating(answers: Record<number, unknown>, id: number): number | null {
  const v = answers[id];
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3 ? v : null;
}

const RATED_QUESTIONS = questions.filter((q) => RATED.has(q.type) && !SENSITIVE_QUESTION_IDS.has(q.id));

/** Question ids whose answer on `latest` is lower than on `first`, in question order. */
export function goldenPatches(first: Record<number, unknown>, latest: Record<number, unknown>): number[] {
  return RATED_QUESTIONS.filter((q) => {
    const before = rating(first, q.id);
    const now = rating(latest, q.id);
    return before !== null && now !== null && now < before;
  }).map((q) => q.id);
}

/** Question ids whose answer on `latest` is higher than on `first`: harder than when she started. */
export function harderPatches(first: Record<number, unknown>, latest: Record<number, unknown>): number[] {
  return RATED_QUESTIONS.filter((q) => {
    const before = rating(first, q.id);
    const now = rating(latest, q.id);
    return before !== null && now !== null && now > before;
  }).map((q) => q.id);
}

/** The areas a change can be named in: the symptom areas, not "about you" or "your mindset". */
export const CHANGE_AREAS: readonly QuestionDomain[] = [
  "mind-cognition",
  "mood",
  "nervous-system",
  "body",
  "urogenital",
  "other",
  "quality-of-life",
];

/**
 * The area that got better the most between her first and latest blanket:
 * the biggest drop in that area's ratings. Null when nothing got better, or
 * when two areas tie for the most.
 */
export function changedMostArea(
  first: Record<number, unknown>,
  latest: Record<number, unknown>,
): QuestionDomain | null {
  const drops = CHANGE_AREAS.map((area) => {
    let drop = 0;
    for (const q of RATED_QUESTIONS) {
      if (q.domain !== area) continue;
      const before = rating(first, q.id);
      const now = rating(latest, q.id);
      if (before !== null && now !== null) drop += before - now;
    }
    return { area, drop };
  }).sort((a, b) => b.drop - a.drop);
  const [top, next] = drops;
  if (!top || top.drop <= 0) return null;
  if (next && next.drop === top.drop) return null;
  return top.area;
}

/** What a blanket was, as the history writes it. */
export type BlanketKind = "start" | "sixWeeks" | "fourMonths" | "again";

/** A check-in counts as six weeks from five weeks on, and four months from fourteen weeks on. */
export const SIX_WEEKS_FROM_DAYS = 35;
export const FOUR_MONTHS_FROM_DAYS = 98;

/**
 * The first blanket is where she started. Later ones are named by how long
 * after the first she made them; a redo within five weeks (before joining,
 * say) is "answered again".
 */
export function blanketKind(index: number, firstAt: string, at: string): BlanketKind {
  if (index === 0) return "start";
  const days = daysBetween(sastDay(new Date(firstAt)), sastDay(new Date(at)));
  if (days >= FOUR_MONTHS_FROM_DAYS) return "fourMonths";
  if (days >= SIX_WEEKS_FROM_DAYS) return "sixWeeks";
  return "again";
}

export interface BlanketSummary {
  id: string;
  at: string;
  kind: BlanketKind;
  score: ScoreResult["menoScore"];
  band: ScoreResult["scoreBand"];
  /** Golden against her first blanket (none on the first). */
  golden: number[];
  answers: Record<number, unknown>;
}

/** Runs oldest first, ties by id, so "first" and "latest" never depend on query order. */
export function orderRuns(runs: MemberRun[]): MemberRun[] {
  return [...runs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
}

/** Every blanket she has, oldest first, each with its score, band, kind and golden patches. */
export function blanketHistory(runs: MemberRun[]): BlanketSummary[] {
  const ordered = orderRuns(runs);
  const first = ordered[0];
  return ordered.map((run, i) => {
    const score = calculateScore(run.answers);
    return {
      id: run.id,
      at: run.at,
      kind: blanketKind(i, first.at, run.at),
      score: score.menoScore,
      band: score.scoreBand,
      golden: i === 0 ? [] : goldenPatches(first.answers, run.answers),
      answers: run.answers,
    };
  });
}

/** What the "My blanket" screen says about her latest blanket. */
export interface BlanketView {
  latest: BlanketSummary;
  first: BlanketSummary;
  count: number;
  goldenCount: number;
  changedMost: QuestionDomain | null;
  someHarder: boolean;
}

export function blanketView(runs: MemberRun[]): BlanketView | null {
  const history = blanketHistory(runs);
  if (history.length === 0) return null;
  const first = history[0];
  const latest = history[history.length - 1];
  const many = history.length > 1;
  return {
    first,
    latest,
    count: history.length,
    goldenCount: latest.golden.length,
    changedMost: many ? changedMostArea(first.answers, latest.answers) : null,
    someHarder: many && harderPatches(first.answers, latest.answers).length > 0,
  };
}

/** The questions a run shows (its skip conditions applied), for drawing its blanket. */
export function visibleFor(answers: Record<number, unknown>): Question[] {
  return questions.filter((q) => !q.skipCondition || !q.skipCondition(answers));
}
