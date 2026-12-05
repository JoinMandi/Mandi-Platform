/**
 * Her summary for her doctor (TP48, /d/[token]). Pure, no I/O.
 *
 * Only what the spec lists: MenoScore and band, her three hardest areas,
 * the flags (safety Q17, specialist Q43 and Q54), her voice recording answer
 * (C4), her "Before your consultation" answers, her diary for the last 30
 * days, her "see sooner" reasons and every answer by section. Never her name,
 * email or phone number.
 */
import { calculateScore, hardestDomains, type ScoreBand } from "./scoring";
import { DOMAIN_ORDER, questions, type Question, type QuestionDomain } from "./questions";
import { orderRuns, type MemberRun } from "./member-blankets";
import { addDays, type DayKey } from "./member-dates";
import { DAILY_ITEMS } from "./member-diary";

export interface SummaryFlags {
  /** Q17 answered 2 or 3: thoughts of self-harm. */
  safety: boolean;
  /** Q43 answered 2 or 3: a long-term condition is getting worse. */
  q43: boolean;
  /** Q54: the conditions she named that make her worry about hormone treatment. */
  q54: string[];
}

const Q54_FLAGGED = ["cancer", "autoimmune", "cardiovascular", "psychiatric", "not-sure"] as const;

export function summaryFlags(answers: Record<number, unknown>): SummaryFlags {
  const n = (id: number) => (typeof answers[id] === "number" ? (answers[id] as number) : 0);
  const q54 = Array.isArray(answers[54]) ? (answers[54] as unknown[]) : [];
  return {
    safety: n(17) >= 2,
    q43: n(43) >= 2,
    q54: Q54_FLAGGED.filter((c) => q54.includes(c)),
  };
}

export interface DiaryRow {
  /** "mood", "energy", "sleep" or "q29". */
  item: string;
  /** Oldest first, one per day for 30 days: 0 to 3, or null for no entry. */
  values: (number | null)[];
}

export const DIARY_DAYS = 30;

/** One small bar row per diary item, last 30 days ending today. Daily items first, then her six in question order. */
export function diaryRows(entries: readonly { entry_date: DayKey; item: string; value: number }[], today: DayKey): DiaryRow[] {
  const from = addDays(today, -(DIARY_DAYS - 1));
  const days = Array.from({ length: DIARY_DAYS }, (_, i) => addDays(from, i));
  const byItem = new Map<string, Map<DayKey, number>>();
  for (const e of entries) {
    if (e.entry_date < from || e.entry_date > today) continue;
    if (!byItem.has(e.item)) byItem.set(e.item, new Map());
    byItem.get(e.item)!.set(e.entry_date, e.value);
  }
  const order = (item: string) => {
    const daily = (DAILY_ITEMS as readonly string[]).indexOf(item);
    return daily >= 0 ? daily : 100 + Number(item.replace(/^q/, ""));
  };
  return Array.from(byItem.keys())
    .sort((a, b) => order(a) - order(b))
    .map((item) => ({ item, values: days.map((d) => byItem.get(item)!.get(d) ?? null) }));
}

export interface AnswerSection {
  domain: QuestionDomain;
  questions: Question[];
}

/** Every question she was shown, by section in the questionnaire's order. */
export function answerSections(answers: Record<number, unknown>): AnswerSection[] {
  const shown = questions.filter((q) => !q.skipCondition || !q.skipCondition(answers));
  return DOMAIN_ORDER.map((domain) => ({ domain, questions: shown.filter((q) => q.domain === domain) })).filter(
    (s) => s.questions.length > 0,
  );
}

export interface DoctorSummaryModel {
  /** Her latest questionnaire: answers and when she sent it. Null when none came through. */
  latest: { answers: Record<number, unknown>; at: string } | null;
  score: { menoScore: number; band: ScoreBand } | null;
  hardest: { domain: string; percent: number }[];
  flags: SummaryFlags;
  diary: DiaryRow[];
  sections: AnswerSection[];
}

/** The parts of her summary that come from her questionnaire and diary. */
export function buildSummary(
  runs: MemberRun[],
  diary: readonly { entry_date: DayKey; item: string; value: number }[],
  today: DayKey,
): DoctorSummaryModel {
  const ordered = orderRuns(runs);
  const last = ordered[ordered.length - 1] ?? null;
  if (!last) {
    return { latest: null, score: null, hardest: [], flags: { safety: false, q43: false, q54: [] }, diary: diaryRows(diary, today), sections: [] };
  }
  const score = calculateScore(last.answers);
  return {
    latest: { answers: last.answers, at: last.at },
    score: { menoScore: score.menoScore, band: score.scoreBand },
    hardest: hardestDomains(last.answers).map((d) => ({ domain: d.domain, percent: d.percent })),
    flags: summaryFlags(last.answers),
    diary: diaryRows(diary, today),
    sections: answerSections(last.answers),
  };
}
