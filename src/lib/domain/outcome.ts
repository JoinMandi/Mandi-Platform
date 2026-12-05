/**
 * The doctor's outcome form (TP51). Pure, no I/O.
 *
 * The six-week follow-up date and time are required: without them the form
 * can't be sent, and with them the follow-up appointment is booked and her
 * TP53 screen shows. Treatment plan rows are kept for reminder timing only:
 * they never go into an email, Slack or a log, and reminders never name the
 * medicine.
 */
import type { JourneyStep } from "./journey";
import { sastInstant } from "./member-dates";

export const ATTENDED = ["yes", "no_show", "rescheduled"] as const;
export type Attended = (typeof ATTENDED)[number];

export const READ_SUMMARY = ["before", "during", "no"] as const;
export type ReadSummary = (typeof READ_SUMMARY)[number];

export const CHANGED = ["treatment_started", "dose_changed", "tests_requested", "referred", "nothing"] as const;
export type Changed = (typeof CHANGED)[number];

export const FREQUENCIES = ["daily", "nightly", "twice_week", "every_3_4_days", "other"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const REFERRED_TO = ["gynaecologist", "psychiatrist_psychologist", "other", "none"] as const;
export type ReferredTo = (typeof REFERRED_TO)[number];

export const MAX_TREATMENT_ROWS = 10;
export const TREATMENT_MAX = 120;

export interface TreatmentRow {
  treatment: string;
  frequency: Frequency;
  /** "2027-01-08", or null. */
  startsOn: string | null;
}

export interface Outcome {
  attended: Attended;
  readSummary: ReadSummary | null;
  changed: Changed[];
  treatments: TreatmentRow[];
  /** ISO timestamp of the six-week follow-up. */
  followUpAt: string;
  referredTo: ReferredTo | null;
  feeRand: number | null;
  usefulness: number | null;
}

export type OutcomeError = "attended" | "followUp" | "followUpPast";

function one<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function several<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return allowed.filter((c) => list.includes(c));
}

function whole(value: unknown, min: number, max: number): number | null {
  const v = typeof value === "number" ? value : typeof value === "string" && /^\d{1,6}$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(v) && v >= min && v <= max ? v : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The form is ready to send: attendance chosen and the follow-up date and time filled. */
export function canSendOutcome(form: { attended?: unknown; followUpDay?: unknown; followUpTime?: unknown }): boolean {
  return one(form.attended, ATTENDED) !== null && sastInstant(form.followUpDay, form.followUpTime) !== null;
}

/** Checks the form. The follow-up must be a real SAST date and time, after now. */
export function sanitiseOutcome(
  raw: Record<string, unknown>,
  now: Date,
): { ok: true; value: Outcome } | { ok: false; error: OutcomeError } {
  const attended = one(raw.attended, ATTENDED);
  if (!attended) return { ok: false, error: "attended" };
  const followUp = sastInstant(raw.followUpDay, raw.followUpTime);
  if (!followUp) return { ok: false, error: "followUp" };
  if (followUp.getTime() <= now.getTime()) return { ok: false, error: "followUpPast" };

  let changed = several(raw.changed, CHANGED);
  if (changed.length > 1) changed = changed.filter((c) => c !== "nothing");

  const treatments: TreatmentRow[] = [];
  const rows = Array.isArray(raw.treatments) ? raw.treatments : [];
  for (const r of rows.slice(0, MAX_TREATMENT_ROWS)) {
    const row = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const treatment = typeof row.treatment === "string" ? row.treatment.trim().slice(0, TREATMENT_MAX) : "";
    if (!treatment) continue;
    const startsOn = typeof row.startsOn === "string" && DAY.test(row.startsOn) ? row.startsOn : null;
    treatments.push({ treatment, frequency: one(row.frequency, FREQUENCIES) ?? "other", startsOn });
  }

  return {
    ok: true,
    value: {
      attended,
      readSummary: one(raw.readSummary, READ_SUMMARY),
      changed,
      treatments,
      followUpAt: followUp.toISOString(),
      referredTo: one(raw.referredTo, REFERRED_TO),
      feeRand: whole(raw.feeRand, 0, 20000),
      usefulness: whole(raw.usefulness, 1, 5),
    },
  };
}

/** The appointment's status after the outcome. */
export function appointmentStatusFor(attended: Attended): "attended" | "no_show" | "rescheduled" {
  return attended === "yes" ? "attended" : attended;
}

/** Her journey step after the outcome: attended, a no-show, or booked again. */
export function journeyStepFor(attended: Attended): JourneyStep {
  if (attended === "yes") return "attended";
  if (attended === "no_show") return "no_show";
  return "booked";
}
