/**
 * Dates and times in the member area (Stage 8a). Always South African time
 * (SAST, UTC+2, no daylight saving), and always written out in her language:
 * "Wednesday 20 January" / "Woensdag 20 Januarie", or "14 Dec". Never
 * 12/4/2026. Pure: the month and day names are here, not in Intl, so the
 * server and her browser write the same thing.
 */

export type MemberLanguage = "en" | "af";

export function memberLanguage(value: string | null | undefined): MemberLanguage {
  return (value ?? "").slice(0, 2).toLowerCase() === "af" ? "af" : "en";
}

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;

const MONTHS: Record<MemberLanguage, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  af: ["Januarie", "Februarie", "Maart", "April", "Mei", "Junie", "Julie", "Augustus", "September", "Oktober", "November", "Desember"],
};

const MONTHS_SHORT: Record<MemberLanguage, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  af: ["Jan", "Feb", "Mrt", "Apr", "Mei", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Des"],
};

const DAYS: Record<MemberLanguage, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  af: ["Sondag", "Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrydag", "Saterdag"],
};

/** A calendar day, as stored in a `date` column: "2026-12-14". */
export type DayKey = string;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== "string") return false;
  const m = DAY_KEY.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

/** The moment as SAST wall-clock parts. */
function sast(at: Date): Date {
  return new Date(at.getTime() + SAST_OFFSET_MS);
}

/** Today's date in South Africa: "2026-12-14". */
export function sastDay(at: Date): DayKey {
  return sast(at).toISOString().slice(0, 10);
}

/** The SAST hour, 0–23. */
export function sastHour(at: Date): number {
  return sast(at).getUTCHours();
}

/** A day key, or the SAST day of a timestamp. */
function dayOf(value: Date | string): Date {
  if (typeof value === "string" && isDayKey(value)) return new Date(`${value}T00:00:00Z`);
  const at = typeof value === "string" ? new Date(value) : value;
  return new Date(`${sastDay(at)}T00:00:00Z`);
}

/** "Wednesday 20 January" / "Woensdag 20 Januarie". */
export function longDate(value: Date | string, lang: MemberLanguage): string {
  const d = dayOf(value);
  return `${DAYS[lang][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** "20 January" / "20 Januarie". */
export function dayMonth(value: Date | string, lang: MemberLanguage): string {
  const d = dayOf(value);
  return `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** "14 Dec" / "14 Des". */
export function shortDate(value: Date | string, lang: MemberLanguage): string {
  const d = dayOf(value);
  return `${d.getUTCDate()} ${MONTHS_SHORT[lang][d.getUTCMonth()]}`;
}

export type Greeting = "morning" | "afternoon" | "evening";

/** Good morning before 12:00 SAST, good afternoon until 17:00, then good evening. */
export function greetingFor(at: Date): Greeting {
  const hour = sastHour(at);
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

/** Whole days from `from` to `to` (both day keys). */
export function daysBetween(from: DayKey, to: DayKey): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The day key `n` days after `day`. */
export function addDays(day: DayKey, n: number): DayKey {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** The SAST wall-clock time of a moment: "18:00". */
export function sastTime(at: Date | string): string {
  const d = sast(typeof at === "string" ? new Date(at) : at);
  return d.toISOString().slice(11, 16);
}

/** A SAST day and wall-clock time ("2027-01-07", "18:00") as the moment it is, or null when either is not valid. */
export function sastInstant(day: unknown, time: unknown): Date | null {
  if (!isDayKey(day) || typeof time !== "string") return null;
  const m = TIME.exec(time);
  if (!m) return null;
  return new Date(Date.parse(`${day}T${m[1]}:${m[2]}:00Z`) - SAST_OFFSET_MS);
}
