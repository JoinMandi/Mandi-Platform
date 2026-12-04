/**
 * The daily diary (Stage 8a: TP25, TP25b). Pure, no I/O.
 *
 * Every day: mood, energy and sleep. Then "her six": the six symptoms with
 * the highest answers on her latest blanket, ties by question order. They
 * change when a new blanket is made. One entry per day per item; saving
 * again the same day replaces that day's answers.
 *
 * Every item is stored as 0–3, the index of the pill she chose:
 *   mood    Low, Okay, Good, Great           (higher is better)
 *   energy  Very low, Low, Okay, Good        (higher is better)
 *   sleep and the six: None, Mild, Moderate, Severe (higher is harder)
 */
import { questions } from "./questions";
import { addDays, type DayKey } from "./member-dates";

export const DAILY_ITEMS = ["mood", "energy", "sleep"] as const;
export type DailyItem = (typeof DAILY_ITEMS)[number];
/** A symptom item is its question id: "q29". */
export type SymptomItem = `q${number}`;
export type DiaryItem = DailyItem | SymptomItem;

export const SIX = 6;

/** The pill labels per item, as locale keys under member.diary.choice. */
export type ChoiceScale = "mood" | "energy" | "severity";
export const CHOICES: Record<ChoiceScale, readonly [string, string, string, string]> = {
  mood: ["low", "okay", "good", "great"],
  energy: ["veryLow", "low", "okay", "good"],
  severity: ["none", "mild", "moderate", "severe"],
};

export function scaleFor(item: DiaryItem): ChoiceScale {
  if (item === "mood") return "mood";
  if (item === "energy") return "energy";
  return "severity";
}

/**
 * The questions that can be one of her six: the rated symptom questions
 * (Q6–Q43). Not Q16 or Q17 (the sensitive ones, never a daily tick box),
 * not Q20 (sleep is asked every day already), and not the "impact on your
 * life" questions (Q44 on), which are not symptoms.
 */
const SYMPTOM_IDS: readonly number[] = questions
  .filter((q) => q.type === "scale" && q.id >= 6 && q.id <= 43 && ![16, 17, 20].includes(q.id))
  .map((q) => q.id);

export function isSymptomCandidate(id: number): boolean {
  return SYMPTOM_IDS.includes(id);
}

/** Her six: question ids, highest answer first, ties by question order. Fewer only if she answered fewer. */
export function diarySix(latestAnswers: Record<number, unknown> | null): number[] {
  if (!latestAnswers) return [];
  return SYMPTOM_IDS.map((id, order) => ({ id, order, v: latestAnswers[id] }))
    .filter((x): x is { id: number; order: number; v: number } => typeof x.v === "number" && x.v >= 0 && x.v <= 3)
    .sort((a, b) => b.v - a.v || a.order - b.order)
    .slice(0, SIX)
    .map((x) => x.id);
}

/** Today's items, in order: the three every-day ones, then her six. */
export function diaryItems(latestAnswers: Record<number, unknown> | null): DiaryItem[] {
  return [...DAILY_ITEMS, ...diarySix(latestAnswers).map((id) => `q${id}` as SymptomItem)];
}

export function isDiaryItem(value: unknown): value is DiaryItem {
  if (typeof value !== "string") return false;
  if ((DAILY_ITEMS as readonly string[]).includes(value)) return true;
  const m = /^q(\d{1,2})$/.exec(value);
  return !!m && isSymptomCandidate(Number(m[1]));
}

export function questionIdOf(item: DiaryItem): number | null {
  const m = /^q(\d{1,2})$/.exec(item);
  return m ? Number(m[1]) : null;
}

/**
 * Checks a day's answers against today's items. Every item needs a value
 * 0–3; nothing else is accepted. Null when anything is missing or wrong.
 */
export function readDiaryDay(
  raw: Record<string, unknown>,
  items: readonly DiaryItem[],
): { item: DiaryItem; value: number }[] | null {
  const out: { item: DiaryItem; value: number }[] = [];
  for (const item of items) {
    const v = typeof raw[item] === "string" ? Number(raw[item]) : raw[item];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 3) return null;
    out.push({ item, value: v });
  }
  return out;
}

/**
 * How many days in a row she has filled in the diary, ending today, or
 * yesterday when today is still to come (the run isn't broken until the day
 * is over).
 */
export function diaryStreak(filledDays: readonly DayKey[], today: DayKey): number {
  const days = new Set(filledDays);
  let day = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

// ── TP25b, the low-energy rule (NOT switched on) ──────────────────

/**
 * Off unless DIARY_ADAPTIVE_ENABLED is exactly "true". It stays off until the
 * Mandi Doctor has signed the rule off.
 */
export function diaryAdaptiveOn(flag: string | undefined): boolean {
  return flag === "true";
}

/** Energy at or below "Low" (Very low = 0, Low = 1). */
export const LOW_ENERGY_MAX = 1;
/** Days in a row of low energy before the rule fires. */
export const LOW_ENERGY_DAYS = 3;

/**
 * True when her energy was Very low or Low on each of the last three days she
 * could have filled in, ending today (or yesterday, if today isn't saved yet).
 * A missing day breaks the run. What the diary does when it fires is for the
 * Mandi Doctor to sign off; until then nothing calls this with the flag on.
 */
export function lowEnergyRuleFires(energyByDay: Readonly<Record<DayKey, number>>, today: DayKey): boolean {
  let day = energyByDay[today] !== undefined ? today : addDays(today, -1);
  for (let i = 0; i < LOW_ENERGY_DAYS; i++) {
    const v = energyByDay[day];
    if (v === undefined || v > LOW_ENERGY_MAX) return false;
    day = addDays(day, -1);
  }
  return true;
}
