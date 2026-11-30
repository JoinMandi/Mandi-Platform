/**
 * The way into the paywall: the language check before it, and "Not now"
 * with her reason. Pure, no I/O.
 */
import type { JourneyStep } from "./journey";

/** From the paywall on, Mandi is in English or Afrikaans for now. */
export const JOIN_LANGUAGES = ["en", "af"] as const;
export type JoinLanguage = (typeof JOIN_LANGUAGES)[number];

/** isiZulu and isiXhosa are shown on the language check as "Coming soon". */
export const COMING_SOON_LANGUAGES = ["zu", "xh"] as const;

/** Afrikaans stays Afrikaans; every other language starts on English. */
export function defaultJoinLanguage(current: string | null | undefined): JoinLanguage {
  return (current ?? "").slice(0, 2) === "af" ? "af" : "en";
}

export function isJoinLanguage(value: unknown): value is JoinLanguage {
  return typeof value === "string" && (JOIN_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Her reason for "Not now", as a fixed code. Free text is never asked for or
 * stored: the reason goes into the research journey, which holds no words of hers.
 */
export const DECLINE_REASONS = ["too_expensive", "not_sure", "later", "other"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export function isDeclineReason(value: unknown): value is DeclineReason {
  return typeof value === "string" && (DECLINE_REASONS as readonly string[]).includes(value);
}

/** "Not now" records `declined` only from the paywall or after a failed payment. */
export function canDecline(current: JourneyStep | null): boolean {
  return current === "paywall_seen" || current === "payment_failed";
}
