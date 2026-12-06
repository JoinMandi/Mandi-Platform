/**
 * Doctor onboarding (Stage 7c): the five sections a doctor fills in on her
 * private link, /d/welcome/[token]. Pure, no I/O.
 *
 * Nothing is required until Submit; Submit needs the four agreements. Each
 * section is cleaned here before it is saved: text trimmed and cut to length,
 * choices checked against the allowed lists, links https only.
 */
import { isHttpsLink } from "./appointments";
import { DOCTOR_LANGUAGES } from "./doctor-languages";
import { sanitiseExtraChoice, type ExtraQuestionId } from "./extra-questions";

export const ONBOARDING_SECTIONS = ["about", "appointments", "fees", "before", "agreements"] as const;
export type OnboardingSection = (typeof ONBOARDING_SECTIONS)[number];

export const ONBOARDING_STATUSES = ["not_sent", "sent", "started", "submitted"] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

/** The admin pill: the stored status, or Live once the team has published her. */
export type OnboardingPill = OnboardingStatus | "live";

export const HOURS = ["weekday_mornings", "weekday_afternoons", "weekday_evenings", "saturdays"] as const;
export type Hours = (typeof HOURS)[number];

export const AGREEMENTS = ["recording", "cover", "training", "notes"] as const;
export type Agreement = (typeof AGREEMENTS)[number];

export const BOOKING_MODES = ["mandi", "own"] as const;
export type BookingMode = (typeof BOOKING_MODES)[number];

export const VIDEO_PLATFORMS = ["teams", "teams_help", "other"] as const;
export type VideoPlatform = (typeof VIDEO_PLATFORMS)[number];

/** The four pills; "Other" opens the rest of the languages a Mandi doctor can consult in. */
export const MAIN_LANGUAGES = ["English", "Afrikaans", "isiZulu", "isiXhosa"] as const;
export const OTHER_LANGUAGES: readonly string[] = DOCTOR_LANGUAGES.filter((l) => !(MAIN_LANGUAGES as readonly string[]).includes(l));

export const ONBOARDING_BIO_MAX = 400;
export const NOTE_MAX = 1000;
export const FEE_MAX = 20000;
/** An onboarding link works for 30 days; a new one cancels the old one. */
export const ONBOARDING_LINK_DAYS = 30;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export interface AboutAnswers {
  name: string;
  practiceName: string;
  town: string;
  hpcsa: string;
  languages: string[];
  bio: string;
}

export interface AppointmentAnswers {
  bookingMode: BookingMode | null;
  bookingUrl: string;
  bookingUrlQuick: string;
  video: VideoPlatform | null;
  videoOther: string;
  hours: Hours[];
}

export interface FeeAnswers {
  feeFirst: number | null;
  feeFollowUp: number | null;
  feeQuick: number | null;
  claimsHelp: boolean | null;
}

export interface BeforeAnswers {
  extras: ExtraQuestionId[];
  note: string;
}

export type AgreementAnswers = Record<Agreement, boolean>;

export interface SectionValues {
  about: AboutAnswers;
  appointments: AppointmentAnswers;
  fees: FeeAnswers;
  before: BeforeAnswers;
  agreements: AgreementAnswers;
}

export type OnboardingIssue =
  | "name"
  | "practiceName"
  | "town"
  | "hpcsa"
  | "bio"
  | "bookingUrl"
  | "bookingUrlQuick"
  | "videoOther"
  | "fee"
  | "note"
  | "agreements";

export type SectionResult<S extends OnboardingSection> =
  | { ok: true; section: S; value: SectionValues[S] }
  | { ok: false; issues: OnboardingIssue[] };

/** Letters (Latin, with accents), spaces, . ' - : the same as an email's name field. */
const NAME = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F' .-]{0,79}$/;
const HPCSA = /^[A-Za-z0-9 /-]{2,20}$/;

function obj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Keeps line breaks (bio, note), trims each end. */
function longText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
}

function pick<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : null;
}

function picks<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  const list = Array.isArray(value) ? value : [];
  return allowed.filter((a) => list.includes(a));
}

function yes(value: unknown): boolean {
  return value === true || value === "on" || value === "true";
}

/** "R 650", "650" → 650; empty → null; anything else → undefined (refused). */
export function randAmount(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 && value <= FEE_MAX ? value : undefined;
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/^\s*R\s*/i, "").replace(/[\s,]/g, "");
  if (cleaned === "") return null;
  if (!/^\d{1,5}$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return n <= FEE_MAX ? n : undefined;
}

export function sanitiseAbout(raw: unknown): SectionResult<"about"> {
  const r = obj(raw);
  const issues: OnboardingIssue[] = [];
  const name = text(r.name, 80);
  const practiceName = text(r.practiceName, 120);
  const town = text(r.town, 80);
  const hpcsa = text(r.hpcsa, 20);
  const bio = longText(r.bio);
  if (name && !NAME.test(name.replace(/^dr\.?\s+/i, ""))) issues.push("name");
  if (town && !NAME.test(town)) issues.push("town");
  if (hpcsa && !HPCSA.test(hpcsa)) issues.push("hpcsa");
  if (bio.length > ONBOARDING_BIO_MAX) issues.push("bio");
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    section: "about",
    value: { name, practiceName, town, hpcsa, languages: picks(r.languages, DOCTOR_LANGUAGES as readonly string[]), bio },
  };
}

export function sanitiseAppointments(raw: unknown): SectionResult<"appointments"> {
  const r = obj(raw);
  const issues: OnboardingIssue[] = [];
  const bookingMode = pick(r.bookingMode, BOOKING_MODES);
  const video = pick(r.video, VIDEO_PLATFORMS);
  // Her own links only count when she uses her own booking page.
  const bookingUrl = bookingMode === "own" ? text(r.bookingUrl, 500) : "";
  const bookingUrlQuick = bookingMode === "own" ? text(r.bookingUrlQuick, 500) : "";
  const videoOther = video === "other" ? text(r.videoOther, 60) : "";
  if (bookingUrl && !isHttpsLink(bookingUrl)) issues.push("bookingUrl");
  if (bookingUrlQuick && !isHttpsLink(bookingUrlQuick)) issues.push("bookingUrlQuick");
  if (videoOther && /[<>{}[\]\\]|https?:/i.test(videoOther)) issues.push("videoOther");
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, section: "appointments", value: { bookingMode, bookingUrl, bookingUrlQuick, video, videoOther, hours: picks(r.hours, HOURS) } };
}

export function sanitiseFees(raw: unknown): SectionResult<"fees"> {
  const r = obj(raw);
  const feeFirst = randAmount(r.feeFirst);
  const feeFollowUp = randAmount(r.feeFollowUp);
  const feeQuick = randAmount(r.feeQuick);
  if (feeFirst === undefined || feeFollowUp === undefined || feeQuick === undefined) return { ok: false, issues: ["fee"] };
  const claimsHelp = r.claimsHelp === true || r.claimsHelp === "yes" ? true : r.claimsHelp === false || r.claimsHelp === "no" ? false : null;
  return { ok: true, section: "fees", value: { feeFirst, feeFollowUp, feeQuick, claimsHelp } };
}

export function sanitiseBefore(raw: unknown): SectionResult<"before"> {
  const r = obj(raw);
  const note = longText(r.note);
  if (note.length > NOTE_MAX) return { ok: false, issues: ["note"] };
  return { ok: true, section: "before", value: { extras: sanitiseExtraChoice(r.extras), note } };
}

export function sanitiseAgreements(raw: unknown): SectionResult<"agreements"> {
  const r = obj(raw);
  return {
    ok: true,
    section: "agreements",
    value: { recording: yes(r.recording), cover: yes(r.cover), training: yes(r.training), notes: yes(r.notes) },
  };
}

export function isOnboardingSection(value: unknown): value is OnboardingSection {
  return typeof value === "string" && (ONBOARDING_SECTIONS as readonly string[]).includes(value);
}

/** Any section, cleaned. */
export function sanitiseSection(section: OnboardingSection, raw: unknown): SectionResult<OnboardingSection> {
  switch (section) {
    case "about":
      return sanitiseAbout(raw);
    case "appointments":
      return sanitiseAppointments(raw);
    case "fees":
      return sanitiseFees(raw);
    case "before":
      return sanitiseBefore(raw);
    case "agreements":
      return sanitiseAgreements(raw);
  }
}

/** When each agreement was ticked: kept if still ticked, now if newly ticked, cleared if unticked. */
export function agreementTimes(
  ticked: AgreementAnswers,
  before: Record<Agreement, string | null>,
  now: Date,
): Record<Agreement, string | null> {
  const out = {} as Record<Agreement, string | null>;
  for (const a of AGREEMENTS) out[a] = ticked[a] ? before[a] ?? now.toISOString() : null;
  return out;
}

export function allAgreed(times: Record<Agreement, string | null>): boolean {
  return AGREEMENTS.every((a) => Boolean(times[a]));
}

/** The status after she saves a section: Sent becomes Started; Submitted stays. */
export function statusAfterSave(status: OnboardingStatus): OnboardingStatus {
  return status === "submitted" ? "submitted" : "started";
}

/** Sections marked done, in order, with this one added. */
export function withSectionDone(done: readonly string[], section: OnboardingSection): OnboardingSection[] {
  return ONBOARDING_SECTIONS.filter((s) => s === section || done.includes(s));
}

/** The step the progress row highlights: the first not yet saved, or the last. */
export function currentSection(done: readonly string[]): OnboardingSection {
  return ONBOARDING_SECTIONS.find((s) => !done.includes(s)) ?? "agreements";
}

export function onboardingPill(published: boolean, status: OnboardingStatus | null): OnboardingPill {
  return published ? "live" : status ?? "not_sent";
}

/**
 * Going Live is the team's own switch, refused until she has submitted. A
 * doctor already live stays live; only the move to Live is checked.
 */
export function liveAllowed(wasPublished: boolean, published: boolean, status: OnboardingStatus | null): boolean {
  return !published || wasPublished || status === "submitted";
}

export function onboardingLinkExpiry(now: Date): Date {
  return new Date(now.getTime() + ONBOARDING_LINK_DAYS * 24 * 60 * 60 * 1000);
}

/** "Dr Naledi Dlamini" → "Dlamini". */
/**
 * "Your doctor" says "Dr X helps you claim from your medical aid" only when
 * the doctor answered Yes in onboarding. No, or no answer yet: no line.
 */
export function showsClaimsLine(claimsHelp: boolean | null | undefined): boolean {
  return claimsHelp === true;
}

export function doctorSurname(name: string): string {
  const parts = name.trim().replace(/^dr\.?\s+/i, "").split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

export type PhotoType = "jpeg" | "png";
export type PhotoIssue = "empty" | "tooBig" | "type";

/** JPEG or PNG by its first bytes, not by its name or the browser's word. */
export function photoType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return "png";
  return null;
}

export function photoCheck(size: number, head: Uint8Array): { ok: true; type: PhotoType } | { ok: false; issue: PhotoIssue } {
  if (size <= 0) return { ok: false, issue: "empty" };
  if (size > PHOTO_MAX_BYTES) return { ok: false, issue: "tooBig" };
  const type = photoType(head);
  return type ? { ok: true, type } : { ok: false, issue: "type" };
}
