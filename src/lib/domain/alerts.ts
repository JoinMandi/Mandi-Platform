/**
 * Team alerts for #pilot-alerts (TP65, TP67). Pure. An alert names a pilot ID
 * and an event, with at most her price group, her language or the joining
 * choice she made: never an answer, a score, a symptom, a name, an email, a
 * phone number or any other health detail. The one alert about a doctor
 * (Stage 7c, onboarding submitted) names her by surname only.
 *
 * The wording is Busi's (Stage 6b). A failed payment is never an alert here:
 * it goes to Busi by email only (src/server/payments.ts).
 */
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";

const PILOT_ID = /^P-\d{4}$/;

/** The proof-of-concept alert's pilot ID: a fixed test ID, not a real participant. */
export const POC_PILOT_ID = "P-0001";

/** True for a pilot ID such as P-0001. */
export function isPilotId(value: unknown): value is string {
  return typeof value === "string" && PILOT_ID.test(value);
}

/** 142 → "P-0142". Throws for anything that is not a pilot number (1 to 9999). */
export function pilotId(pilotNo: number): string {
  if (!Number.isInteger(pilotNo) || pilotNo < 1 || pilotNo > 9999) throw new Error("not a pilot number");
  return `P-${String(pilotNo).padStart(4, "0")}`;
}

/** "P-0142" → 142, or null for anything else. */
export function pilotNoFrom(value: unknown): number | null {
  if (!isPilotId(value)) return null;
  const n = Number(value.slice(2));
  return n >= 1 ? n : null;
}

/** "R99" or "R149". */
export function groupLabel(group: PriceGroup): "R99" | "R149" {
  return group === "A" ? "R99" : "R149";
}

/** After the paywall Mandi is English or Afrikaans: "af" is Afrikaans, everything else English. */
export function languageLabel(lang: string | null | undefined): "English" | "Afrikaans" {
  return (lang ?? "").slice(0, 2).toLowerCase() === "af" ? "Afrikaans" : "English";
}

/** What she chose on another path, as the alert says it. */
const OTHER_PATH: Record<Exclude<PaidReason, "doctor">, string> = {
  diary: "daily diary",
  learn: "Menopause 101",
};

function checked(id: string): string {
  if (!isPilotId(id)) throw new Error("not a pilot ID");
  return id;
}

/**
 * She paid, chose "See a doctor" and gave C3:
 * "New member to match with a doctor. P-0142, R149 group, Afrikaans."
 */
export function matchNeededText(id: string, group: PriceGroup, lang: string | null): string {
  return `New member to match with a doctor. ${checked(id)}, ${groupLabel(group)} group, ${languageLabel(lang)}.`;
}

/**
 * She paid on another path:
 * "Payment received. P-0142, R99 group. Chose: daily diary."
 */
export function paymentReceivedText(id: string, group: PriceGroup, reason: Exclude<PaidReason, "doctor">): string {
  const chose = OTHER_PATH[reason];
  if (!chose) throw new Error("not another path");
  return `Payment received. ${checked(id)}, ${groupLabel(group)} group. Chose: ${chose}.`;
}

/** Not matched 48 hours after paying: "Match overdue (48 h). P-0142. Please match today." */
export function matchOverdueText(id: string): string {
  return `Match overdue (48 h). ${checked(id)}. Please match today.`;
}

/** Stage 7a: her doctor has no booking link (first or 15-minute), so the team sets her appointment. */
export function needsTimeText(id: string): string {
  return `Needs a time. ${checked(id)}. Her doctor has no booking link: please set her appointment.`;
}

/** Stage 7a (TP44b): "Dr [Name] away? See another Mandi doctor". */
export function anotherDoctorText(id: string): string {
  return `Another doctor asked. ${checked(id)}. Her doctor is away: please match a covering doctor.`;
}

/** A doctor's surname as an alert may carry it: one word of letters, apostrophes and hyphens. */
const SURNAME = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F'-]{0,59}$/;

/** Stage 7c: a doctor submitted her onboarding: "A doctor has submitted onboarding. Dr Dlamini." */
export function onboardingSubmittedText(surname: string): string {
  if (!SURNAME.test(surname)) throw new Error("not a surname");
  return `A doctor has submitted onboarding. Dr ${surname}.`;
}

/** Idempotency keys: each alert is queued once per woman (the Stage 7a ones once per woman per doctor or per day, the Stage 7c one once per doctor). */
export const alertKeys = {
  matchNeeded: (visitorId: string) => `match-needed:${visitorId}`,
  paymentReceived: (visitorId: string) => `payment-received:${visitorId}`,
  matchOverdue: (visitorId: string) => `match-overdue:${visitorId}`,
  needsTime: (visitorId: string, doctorId: string) => `needs-time:${visitorId}:${doctorId}`,
  anotherDoctor: (visitorId: string, day: string) => `another-doctor:${visitorId}:${day}`,
  /** Once per doctor: editing after submitting doesn't post again. */
  onboardingSubmitted: (doctorId: string) => `onboarding-submitted:${doctorId}`,
} as const;

/** The /admin/checks test alert: the matching alert for the fixed test ID. */
export function pocAlertText(): string {
  return matchNeededText(POC_PILOT_ID, "B", "en");
}
