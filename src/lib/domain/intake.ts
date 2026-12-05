/**
 * "Before your consultation" (TP46): her answers for her doctor. Pure, no I/O.
 *
 * Every field is optional. What arrives from the form is trimmed, cut to
 * length and checked against the allowed choices; anything else is dropped.
 * Her answers are health data: they live in care.intake_answers (her own
 * rows, and her doctor through her doctor link) and never go into a log, a
 * URL, an email or Slack.
 *
 * Stage 7c: her doctor's extra questions (src/lib/domain/extra-questions.ts)
 * are kept under `extra`, with the same rules, when the flag is on.
 */
import { sanitiseExtraAnswers, type ExtraAnswers, type ExtraQuestionId } from "./extra-questions";

export const HORMONE_CHOICES = ["hrt_now", "hrt_before", "pill_or_iud", "none"] as const;
export type HormoneChoice = (typeof HORMONE_CHOICES)[number];

export const FAMILY_CHOICES = [
  "breast_cancer",
  "ovarian_womb_cancer",
  "blood_clots",
  "heart_disease",
  "stroke",
  "osteoporosis",
  "not_sure",
] as const;
export type FamilyChoice = (typeof FAMILY_CHOICES)[number];

/** "When did you last have", in the 2 by 2 grid's order. */
export const LAST_TESTS = ["pap", "mammogram", "bone_scan", "blood_pressure"] as const;
export type LastTest = (typeof LAST_TESTS)[number];

/** The free-text questions, in the form's order. */
export const INTAKE_TEXTS = [
  "goingOn",
  "treatTogether",
  "allergies",
  "lastPeriod",
  "pregnancies",
  "motherAge",
  "medicalAid",
  "anythingElse",
] as const;
export type IntakeText = (typeof INTAKE_TEXTS)[number];

/** The twelve questions every woman is asked, in the form's order (keys under member.doctor.before). */
export const INTAKE_QUESTION_ORDER = [
  "goingOn",
  "treatTogether",
  "medicines",
  "hormones",
  "allergies",
  "lastPeriod",
  "pregnancies",
  "family",
  "motherAge",
  "lastTests",
  "medicalAid",
  "anythingElse",
] as const;

export interface IntakeMedicine {
  name: string;
  dose: string;
  often: string;
}

export interface IntakeAnswers {
  goingOn: string;
  treatTogether: string;
  medicines: IntakeMedicine[];
  hormones: HormoneChoice[];
  allergies: string;
  lastPeriod: string;
  pregnancies: string;
  family: FamilyChoice[];
  motherAge: string;
  lastTests: Partial<Record<LastTest, string>>;
  medicalAid: string;
  selfPay: boolean;
  anythingElse: string;
  /** Her doctor's extra questions (7c); empty unless the flag is on. */
  extra: ExtraAnswers;
}

export const INTAKE_TEXT_MAX = 1000;
export const MEDICINE_FIELD_MAX = 80;
export const MAX_MEDICINES = 15;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function choices<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return allowed.filter((c) => list.includes(c));
}

/** A year between 1940 and 2100, or nothing. */
function year(value: unknown): string {
  const v = typeof value === "string" ? value.trim() : "";
  return /^\d{4}$/.test(v) && Number(v) >= 1940 && Number(v) <= 2100 ? v : "";
}

export function emptyIntake(): IntakeAnswers {
  return {
    goingOn: "",
    treatTogether: "",
    medicines: [],
    hormones: [],
    allergies: "",
    lastPeriod: "",
    pregnancies: "",
    family: [],
    motherAge: "",
    lastTests: {},
    medicalAid: "",
    selfPay: false,
    anythingElse: "",
    extra: {},
  };
}

/**
 * Her answers from anything (the form, or a stored row), cleaned. Never
 * throws. Extra questions are kept only for the ids in `extras`.
 */
export function sanitiseIntake(raw: unknown, extras: readonly ExtraQuestionId[] = []): IntakeAnswers {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = emptyIntake();
  for (const key of INTAKE_TEXTS) out[key] = text(r[key], INTAKE_TEXT_MAX);

  const meds = Array.isArray(r.medicines) ? r.medicines : [];
  for (const m of meds.slice(0, MAX_MEDICINES)) {
    const row = m && typeof m === "object" ? (m as Record<string, unknown>) : {};
    const med = {
      name: text(row.name, MEDICINE_FIELD_MAX),
      dose: text(row.dose, MEDICINE_FIELD_MAX),
      often: text(row.often, MEDICINE_FIELD_MAX),
    };
    if (med.name || med.dose || med.often) out.medicines.push(med);
  }

  out.hormones = choices(r.hormones, HORMONE_CHOICES);
  // "None" with anything else: the others win.
  if (out.hormones.length > 1) out.hormones = out.hormones.filter((h) => h !== "none");
  out.family = choices(r.family, FAMILY_CHOICES);

  const tests = r.lastTests && typeof r.lastTests === "object" ? (r.lastTests as Record<string, unknown>) : {};
  for (const t of LAST_TESTS) {
    const y = year(tests[t]);
    if (y) out.lastTests[t] = y;
  }

  out.selfPay = r.selfPay === true || r.selfPay === "on" || r.selfPay === "true";
  if (out.selfPay) out.medicalAid = "";
  out.extra = sanitiseExtraAnswers(r.extra, extras);
  return out;
}

/** True when she filled in nothing at all. */
export function isIntakeEmpty(a: IntakeAnswers): boolean {
  return (
    INTAKE_TEXTS.every((k) => a[k] === "") &&
    a.medicines.length === 0 &&
    a.hormones.length === 0 &&
    a.family.length === 0 &&
    Object.keys(a.lastTests).length === 0 &&
    Object.keys(a.extra).length === 0 &&
    !a.selfPay
  );
}

/** She can change her answers until her first appointment starts. */
export function intakeEditable(firstStartsAt: string | null, now: Date): boolean {
  return firstStartsAt === null || now.getTime() < Date.parse(firstStartsAt);
}
