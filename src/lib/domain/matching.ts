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

/** True once 48 hours have passed since she paid. */
export function matchIsOverdue(paidAt: Date, now: Date): boolean {
  return now.getTime() - paidAt.getTime() >= MATCH_TARGET_HOURS * HOUR_MS;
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

/**
 * The first name TP37 is signed with, from the admin's address:
 * "hermi@joinmandi.com" → "Hermi", "busi.dlamini@…" → "Busi". Null when the
 * address gives no plain first name.
 */
export function signerName(email: string | null | undefined): string | null {
  const local = (email ?? "").split("@")[0] ?? "";
  const first = local.split(/[._+-]/)[0] ?? "";
  if (!/^[A-Za-z]{2,30}$/.test(first)) return null;
  return first[0].toUpperCase() + first.slice(1).toLowerCase();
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

/** The TP37 fields for a doctor, signed by the admin who matched her. */
export function meetDoctorParams(
  d: DoctorForEmail,
  signedBy: string,
  bookingUrl: string,
): Record<string, string> {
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
    signedBy,
  };
}
