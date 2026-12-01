/**
 * Matching (TP66) and "Meet your doctor" (TP37). Pure: no I/O, no React.
 *
 * Who is in the queue is decided in SQL (src/server/data/matching.ts) from
 * the same three facts named here: her journey is at `paid`, she chose "See
 * a doctor", and her latest C3 is granted. This module shapes what Hermi sees
 * and the fields the email takes.
 */
import type { PaidReason } from "@/lib/domain/joining";
import type { JourneyStep } from "@/lib/domain/journey";

/** "WAITING" turns warm red after this many hours. */
export const WAITING_WARN_HOURS = 24;

/** True when she belongs in the queue. Mirrors the SQL; used to refuse a stale "Match". */
export function inMatchingQueue(input: {
  step: JourneyStep | null;
  paidReason: PaidReason | null;
  c3Granted: boolean;
}): boolean {
  return input.step === "paid" && input.paidReason === "doctor" && input.c3Granted;
}

/** Whole hours since she paid, never negative. */
export function hoursWaiting(paidAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - paidAt.getTime()) / 3_600_000));
}

const SAST = "Africa/Johannesburg";
const PAID_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "16 Dec 21:14", in South African time. */
export function paidLabel(paidAt: Date): string {
  const parts = Object.fromEntries(PAID_FORMAT.formatToParts(paidAt).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.hour}:${parts.minute}`;
}

/** The two languages after the paywall, as the queue shows them. */
export function languageLabel(code: string | null): string {
  return code === "af" ? "Afrikaans" : "English";
}

const SHORT_LANGUAGE: Readonly<Record<string, string>> = {
  English: "Eng",
  Afrikaans: "Afr",
  isiZulu: "Zul",
  isiXhosa: "Xho",
  Sepedi: "Ped",
  Setswana: "Tsw",
  Sesotho: "Sot",
  Xitsonga: "Tso",
  siSwati: "Swa",
  Tshivenda: "Ven",
  isiNdebele: "Nde",
  "South African Sign Language": "SASL",
};

/** ["English", "Afrikaans"] → "Eng, Afr". */
export function shortLanguages(languages: readonly string[] | null): string {
  return (languages ?? []).map((l) => SHORT_LANGUAGE[l] ?? l).join(", ");
}

/**
 * The names the email uses. "Dr Sarah van Dyk" → full "Sarah van Dyk", and
 * "van Dyk" after "Dr" ("Meet your Mandi doctor, Dr van Dyk").
 */
export function doctorNames(name: string): { full: string; short: string } {
  const full = name.trim().replace(/^dr\.?\s+/i, "").replace(/\s+/g, " ");
  const words = full.split(" ");
  return { full, short: words.length > 1 ? words.slice(1).join(" ") : full };
}

/** What a doctor's profile needs before "Meet your doctor" can name them. */
export type DoctorGap = "town" | "intro" | "fee" | "languages";

export function doctorGaps(doctor: {
  town: string | null;
  intro: string | null;
  fee_from_rand: number | null;
  languages: readonly string[] | null;
}): DoctorGap[] {
  const gaps: DoctorGap[] = [];
  if (!doctor.town?.trim()) gaps.push("town");
  if (!doctor.intro?.trim()) gaps.push("intro");
  if (!doctor.fee_from_rand) gaps.push("fee");
  if (!doctor.languages?.length) gaps.push("languages");
  return gaps;
}

/**
 * The fields for "Meet your doctor" (TP37). Only the doctor's details and a
 * link: nothing about her. `queueEmail` checks every field again.
 */
export function meetDoctorParams(
  doctor: {
    name: string;
    town: string | null;
    intro: string | null;
    languages: readonly string[] | null;
    fee_from_rand: number | null;
    fee_to_rand: number | null;
  },
  origin: string,
): Record<string, string> {
  if (doctorGaps(doctor).length > 0) throw new Error("doctor profile incomplete");
  const names = doctorNames(doctor.name);
  return {
    doctorName: names.short,
    doctorFullName: names.full,
    town: doctor.town!.trim(),
    doctorLanguages: (doctor.languages ?? []).join(","),
    doctorIntro: doctor.intro!.trim(),
    feeFrom: String(doctor.fee_from_rand),
    ...(doctor.fee_to_rand && doctor.fee_to_rand !== doctor.fee_from_rand ? { feeTo: String(doctor.fee_to_rand) } : {}),
    // Recording, then booking (Stage 7 fills the calendar).
    bookingUrl: `${origin.replace(/\/$/, "")}/my-doctor/recording`,
  };
}

/** Outbox key: one "Meet your doctor" per woman. */
export function meetDoctorKey(visitorId: string): string {
  return `meet-doctor:${visitorId}`;
}

/**
 * The doctor fields "Meet your doctor" uses, as typed on /admin/doctors:
 * trimmed, empty as null, fees as whole rand (a "to" below "from" is dropped).
 */
export function cleanDoctorDetails(input: {
  town?: unknown;
  intro?: unknown;
  fee_from_rand?: unknown;
  fee_to_rand?: unknown;
}): { town: string | null; intro: string | null; fee_from_rand: number | null; fee_to_rand: number | null } {
  const text = (v: unknown, max: number) => {
    const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
    return s ? s.slice(0, max) : null;
  };
  const rand = (v: unknown) => {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,5}\s*$/.test(v) ? Number(v) : NaN;
    return Number.isInteger(n) && n >= 1 && n <= 99_999 ? n : null;
  };
  const from = rand(input.fee_from_rand);
  const to = rand(input.fee_to_rand);
  return {
    town: text(input.town, 60),
    intro: text(input.intro, 320),
    fee_from_rand: from,
    fee_to_rand: from !== null && to !== null && to >= from ? to : null,
  };
}
