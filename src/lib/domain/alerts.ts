/**
 * Team alerts for #pilot-alerts (Stage 6a, 6b: TP65, TP67). Pure.
 *
 * An alert names a pilot ID and an event, and at most her price group, her
 * language or what she chose. Never a name, an email, a phone number, a
 * score, a symptom or an answer. The wording is Busi's (30 Nov) where it
 * differs from the board. web.alert_outbox has a CHECK with the same three
 * sentences, so nothing else can be queued for Slack.
 *
 * A failed payment is not here on purpose: it goes to Busi by email only.
 */
import type { PriceGroup } from "@/lib/domain/price-group";

const PILOT_ID = /^P-\d{4}$/;

/** The proof-of-concept alert's pilot ID: a fixed test ID, not a real participant. */
export const POC_PILOT_ID = "P-0001";

/** True for a pilot ID such as P-0001. */
export function isPilotId(value: unknown): value is string {
  return typeof value === "string" && PILOT_ID.test(value);
}

/** research.visitors.pilot_number 7 → "P-0007". */
export function pilotId(pilotNumber: number): string {
  if (!Number.isInteger(pilotNumber) || pilotNumber < 1 || pilotNumber > 9999) {
    throw new Error("not a pilot number");
  }
  return `P-${String(pilotNumber).padStart(4, "0")}`;
}

/** "P-0007" → 7, or null for anything that is not a pilot ID. */
export function pilotNumberFrom(value: unknown): number | null {
  return isPilotId(value) ? Number(value.slice(2)) : null;
}

/** How each price group is named to the team: by its price. */
export const GROUP_LABEL: Readonly<Record<PriceGroup, string>> = { A: "R99", B: "R149" };

/** The language she joined in. After the paywall Mandi is English or Afrikaans. */
export type AlertLanguage = "en" | "af";
const LANGUAGE_LABEL: Readonly<Record<AlertLanguage, string>> = { en: "English", af: "Afrikaans" };

/** What she chose on "What matters most" when it is not a doctor. */
export type OtherPath = "diary" | "learn";
const PATH_LABEL: Readonly<Record<OtherPath, string>> = { diary: "daily diary", learn: "Menopause 101" };

function checked(pilot: string): string {
  if (!isPilotId(pilot)) throw new Error("not a pilot ID");
  return pilot;
}

/** She paid, chose "See a doctor" and gave C3. */
export function matchNeededText(pilot: string, group: PriceGroup, language: AlertLanguage): string {
  return `New member to match with a doctor. ${checked(pilot)}, ${GROUP_LABEL[group]} group, ${LANGUAGE_LABEL[language]}.`;
}

/** She paid and chose the daily diary or Menopause 101. */
export function paymentReceivedText(pilot: string, group: PriceGroup, path: OtherPath): string {
  return `Payment received. ${checked(pilot)}, ${GROUP_LABEL[group]} group. Chose: ${PATH_LABEL[path]}.`;
}

/** Not matched 48 hours after paying (the match-overdue job). Once per woman. */
export function matchOverdueText(pilot: string): string {
  return `Match overdue (48 h). ${checked(pilot)}. Please match today.`;
}

/**
 * Minutes after paying when a match is overdue: 48 hours (target: 95% matched
 * within 48 hours). MATCH_OVERDUE_MINUTES can shorten it on staging to test
 * the alert; the alert text still says "48 h".
 */
export const DEFAULT_MATCH_OVERDUE_MINUTES = 2880;

/** MATCH_OVERDUE_MINUTES if it is a whole number from 1 to 2880 (48 hours), else 2880. */
export function matchOverdueMinutes(value: string | undefined): number {
  const v = value?.trim() ?? "";
  if (!/^\d{1,4}$/.test(v)) return DEFAULT_MATCH_OVERDUE_MINUTES;
  const n = Number(v);
  return n >= 1 && n <= DEFAULT_MATCH_OVERDUE_MINUTES ? n : DEFAULT_MATCH_OVERDUE_MINUTES;
}

/** One alert per woman per kind: the outbox key. */
export function alertKey(kind: "match-needed" | "payment-received" | "match-overdue", visitorId: string): string {
  return `${kind}:${visitorId}`;
}
