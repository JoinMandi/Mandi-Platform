/**
 * Matching a paid member with a doctor (TP66, TP37). Pure: no I/O, no React.
 *
 * The queue shows a pilot ID, when she paid, how long she has waited, her
 * language and her price group. Never her name, email, phone, score or
 * answers.
 */

/** Hermi's target: matched within 48 hours of paying. */
export const MATCH_TARGET_HOURS = 48;
/** The queue marks a wait over 24 hours. */
export const WAIT_WARN_HOURS = 24;

const HOUR_MS = 3_600_000;

/** Whole hours since she paid (never negative). */
export function waitingHours(paidAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - paidAt.getTime()) / HOUR_MS));
}

/** "27 h". */
export function waitingLabel(hours: number): string {
  return `${hours} h`;
}

/** True once she has waited more than 24 hours. */
export function waitIsLong(hours: number): boolean {
  return hours > WAIT_WARN_HOURS;
}

/**
 * Minutes after paying before "Match overdue (48 h)": 48 hours. Staging may set
 * MATCH_OVERDUE_MINUTES shorter to test the alert (check 6.4); the alert text
 * still says 48 h.
 */
export const DEFAULT_MATCH_OVERDUE_MINUTES = MATCH_TARGET_HOURS * 60;

/** MATCH_OVERDUE_MINUTES if it is a whole number from 1 to 2880, else 2880. */
export function matchOverdueMinutes(value: string | undefined | null): number {
  const v = (value ?? "").trim();
  if (!/^\d{1,4}$/.test(v)) return DEFAULT_MATCH_OVERDUE_MINUTES;
  const n = Number(v);
  return n >= 1 && n <= DEFAULT_MATCH_OVERDUE_MINUTES ? n : DEFAULT_MATCH_OVERDUE_MINUTES;
}

/** True once `minutes` (default 48 hours) have passed since she paid. */
export function matchIsOverdue(paidAt: Date, now: Date, minutes: number = DEFAULT_MATCH_OVERDUE_MINUTES): boolean {
  return now.getTime() - paidAt.getTime() >= minutes * 60_000;
}

const SAST = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Johannesburg",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "16 Dec 21:14", South African time. */
export function paidLabel(at: Date): string {
  const parts = Object.fromEntries(SAST.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.hour}:${parts.minute}`;
}

const SHORT_LANGUAGE: Record<string, string> = {
  English: "Eng",
  Afrikaans: "Afr",
  isiZulu: "Zul",
  isiXhosa: "Xho",
  Sesotho: "Sot",
  Setswana: "Tsw",
  Sepedi: "Ped",
  Xitsonga: "Tso",
  siSwati: "Swa",
  Tshivenda: "Ven",
  isiNdebele: "Nde",
  "South African Sign Language": "SASL",
};

/** ["English", "Afrikaans"] → "Eng, Afr". */
export function shortLanguages(languages: readonly string[] | null): string {
  return (languages ?? []).map((l) => SHORT_LANGUAGE[l] ?? l.slice(0, 3)).join(", ");
}

/** True when the doctor speaks the language she joined in ("en" or "af"). */
export function speaksHerLanguage(languages: readonly string[] | null, lang: string | null): boolean {
  const wanted = (lang ?? "").slice(0, 2).toLowerCase() === "af" ? "Afrikaans" : "English";
  return (languages ?? []).includes(wanted);
}

/**
 * The two names TP37 uses, from the stored name "Dr Sarah van Dyk":
 * full "Sarah van Dyk" ("We've matched you with Dr Sarah van Dyk") and short
 * "van Dyk" ("Pick a time in Dr van Dyk's calendar").
 */
export function doctorNames(stored: string): { full: string; short: string } {
  const full = stored.trim().replace(/^dr\.?\s+/i, "").replace(/\s+/g, " ");
  const words = full.split(" ");
  return { full, short: words.length > 1 ? words.slice(1).join(" ") : full };
}

export interface DoctorForEmail {
  name: string;
  town: string | null;
  intro: string | null;
  languages: string[] | null;
  fee_from: number | null;
  fee_to: number | null;
}

/** What a doctor's profile still needs before TP37 can be sent for her. */
export type MissingDoctorField = "town" | "intro" | "languages" | "fee";

export function missingForEmail(d: DoctorForEmail): MissingDoctorField[] {
  const missing: MissingDoctorField[] = [];
  if (!d.town?.trim()) missing.push("town");
  if (!d.intro?.trim()) missing.push("intro");
  if (!d.languages || d.languages.length === 0) missing.push("languages");
  if (d.fee_from == null) missing.push("fee");
  return missing;
}

/** The TP37 fields for a doctor. Only the doctor's details and a link: nothing about her. */
export function meetDoctorParams(d: DoctorForEmail, bookingUrl: string): Record<string, string> {
  const missing = missingForEmail(d);
  if (missing.length > 0) throw new Error(`doctor profile incomplete: ${missing.join(", ")}`);
  const names = doctorNames(d.name);
  return {
    doctorName: names.short,
    doctorFullName: names.full,
    town: d.town!.trim(),
    doctorLanguages: d.languages!.join(","),
    doctorIntro: d.intro!.trim(),
    feeFrom: String(d.fee_from),
    ...(d.fee_to != null && d.fee_to !== d.fee_from ? { feeTo: String(d.fee_to) } : {}),
    bookingUrl,
  };
}
