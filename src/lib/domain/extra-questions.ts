/**
 * Extra history questions a doctor can switch on for her patients (Stage 7c).
 * Pure, no I/O.
 *
 * DRAFT LIST, being checked by the Mandi Doctor. This is the content list: to
 * change it, change EXTRA_QUESTIONS here (order, ids, kind) and the wording in
 * public/locales/{en,af}/common.json:
 *   - member.doctor.before.extra.<id>.question / .detail   (what she sees)
 *   - doctorSide.onboarding.extra.<id>.title / .why         (what the doctor sees)
 * Ids are stored on the doctor (web.doctor_onboarding.extra_questions) and in
 * her answers (care.intake_answers.answers.extra), so keep an id once it is
 * in use; a removed id is simply no longer shown.
 *
 * Off unless DOCTOR_EXTRA_QUESTIONS_ENABLED is exactly "true" (staging only
 * until the Mandi Doctor signs the wording off). Her answers are health data
 * with the same rules as the standard twelve: her own rows, her doctor through
 * her live doctor link (C3), never a log, a URL, an email or Slack.
 */

export const EXTRA_QUESTION_IDS = [
  "womb_ovaries_removed",
  "migraine_aura",
  "own_blood_clots",
  "smoking",
  "breast_lumps",
  "liver_disease",
  "blood_pressure",
] as const;
export type ExtraQuestionId = (typeof EXTRA_QUESTION_IDS)[number];

/** "choice": Yes / No / Not sure, with an optional detail line. "text": one short answer. */
export type ExtraQuestionKind = "choice" | "text";

export interface ExtraQuestion {
  id: ExtraQuestionId;
  kind: ExtraQuestionKind;
}

export const EXTRA_QUESTIONS: readonly ExtraQuestion[] = [
  { id: "womb_ovaries_removed", kind: "choice" },
  { id: "migraine_aura", kind: "choice" },
  { id: "own_blood_clots", kind: "choice" },
  { id: "smoking", kind: "choice" },
  { id: "breast_lumps", kind: "choice" },
  { id: "liver_disease", kind: "choice" },
  { id: "blood_pressure", kind: "text" },
];

export const EXTRA_CHOICES = ["yes", "no", "not_sure"] as const;
export type ExtraChoice = (typeof EXTRA_CHOICES)[number];

export interface ExtraAnswer {
  choice?: ExtraChoice;
  detail?: string;
}

export type ExtraAnswers = Partial<Record<ExtraQuestionId, ExtraAnswer>>;

export const EXTRA_DETAIL_MAX = 200;

export function isExtraQuestionId(value: unknown): value is ExtraQuestionId {
  return typeof value === "string" && (EXTRA_QUESTION_IDS as readonly string[]).includes(value);
}

/** Off unless exactly "true". */
export function extraQuestionsOn(value: string | undefined): boolean {
  return value === "true";
}

/** A doctor's choices, cleaned: known ids only, in the content list's order. */
export function sanitiseExtraChoice(raw: unknown): ExtraQuestionId[] {
  const list = Array.isArray(raw) ? raw : [];
  return EXTRA_QUESTION_IDS.filter((id) => list.includes(id));
}

/** The questions she is asked: her doctor's choices, in the content list's order. */
export function extraQuestionsFor(chosen: readonly string[]): ExtraQuestion[] {
  return EXTRA_QUESTIONS.filter((q) => chosen.includes(q.id));
}

/**
 * Her answers to the extras, cleaned. Only questions in `allowed` are kept
 * (her doctor's choices while the flag is on, none while it is off).
 */
export function sanitiseExtraAnswers(raw: unknown, allowed: readonly ExtraQuestionId[]): ExtraAnswers {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: ExtraAnswers = {};
  for (const q of EXTRA_QUESTIONS) {
    if (!allowed.includes(q.id)) continue;
    const v = r[q.id];
    const row = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    const answer: ExtraAnswer = {};
    if (q.kind === "choice" && (EXTRA_CHOICES as readonly unknown[]).includes(row.choice)) answer.choice = row.choice as ExtraChoice;
    const detail = typeof row.detail === "string" ? row.detail.trim().slice(0, EXTRA_DETAIL_MAX) : "";
    if (detail) answer.detail = detail;
    if (answer.choice || answer.detail) out[q.id] = answer;
  }
  return out;
}
