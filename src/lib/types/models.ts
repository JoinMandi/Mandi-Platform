/**
 * App-facing domain models / DTOs — composed shapes the presentation layer
 * consumes. Built from the raw row types in `database.ts`. Keep view-specific
 * composition here so pages never assemble nested DB shapes themselves.
 */
import type { DoctorOnboardingRow, DoctorRow } from "./database";
import type {
  AboutAnswers,
  Agreement,
  AppointmentAnswers,
  BeforeAnswers,
  OnboardingSection,
  OnboardingStatus,
} from "@/lib/domain/doctor-onboarding";

/** What the v4 consent action reports back to the consent screen. */
export type ConsentResult = { ok: true; sessionId: string | null } | { ok: false };

/*
 * /admin/checks: a read-only look at the latest pilot rows. Ids are cut to
 * their first 8 characters in SQL, so a full id never leaves the database.
 * No answers, scores, emails or visitor ids.
 */

export type ConsentCheckRow = {
  id: string;
  code: string;
  wording_version: string;
  language: string | null;
  has_visitor: boolean;
  has_user: boolean;
  /** C5 only: email, whatsapp. */
  channels: string[] | null;
  at: string;
};

export type RunCheckRow = {
  id: string;
  source: string | null;
  status: string;
  has_visitor: boolean;
  at: string;
};

export type JourneyCheckRow = {
  id: string;
  step: string;
  from_step: string | null;
  price_group: string;
  /** "Not now" reason code (price, has_doctor, try_own, not_sure_help, cant_afford_fee, other), else null. */
  reason: string | null;
  at: string;
};

/** "Email me my results": `ok` means C6 is stored and the email is queued. */
export type ResultsEmailResult =
  | { ok: true }
  | { ok: false; error: "ticks" | "email" | "answers" | "visitor" | "limit" | "failed" };

export type OutboxCheckRow = {
  template: string;
  status: string;
  at: string;
};

export type JobRunCheckRow = {
  job: string;
  result: string;
  at: string;
};

/** /admin/checks: the payment webhook inbox, without reference or visitor. */
export type PaymentInboxCheckRow = {
  provider: string;
  type: string;
  processed: boolean;
  at: string;
};

export type AdminChecks = {
  consents: ConsentCheckRow[];
  runs: RunCheckRow[];
  journey: JourneyCheckRow[];
  outbox: OutboxCheckRow[];
  jobRuns: JobRunCheckRow[];
  paymentInbox: PaymentInboxCheckRow[];
};

/** /admin/checks email preview: one template rendered with sample fields. */
export type EmailPreview = {
  template: string;
  /** The language asked for, and the one it is written in. */
  lang: string;
  written: string;
  /** written | machine-drafted | english-only | fallback */
  status: string;
  from: string;
  replyTo: string;
  /** Where the test button can send: dev@, and EMAIL_TEST_TO if set. */
  testTo: { dev: string; extra: string | null };
  subject: string;
  preheader: string;
  html: string;
  text: string;
};

// ── Stage 6b: matching (TP66), funnel and H1 (TP70, TP70b) ───────

/** One woman in the matching queue. A pilot ID, never her name, contact, score or answers. */
export interface MatchQueueItem {
  pilotId: string;
  /** "16 Dec 21:14", SAST. */
  paid: string;
  waitingHours: number;
  /** "English" or "Afrikaans": the language she gave C3 in. */
  language: "English" | "Afrikaans";
  /** We don't ask her province yet. */
  province: string | null;
  group: "R99" | "R149";
}

/** A published doctor, as the matching screen shows her. */
export interface MatchDoctorItem {
  id: string;
  name: string;
  /** "Eng, Afr". */
  languages: string;
  speaksEnglish: boolean;
  speaksAfrikaans: boolean;
  town: string | null;
  /** Members matched with her whose journey is still going. */
  active: number;
  /** What her profile still needs before TP37 can go: town, intro, languages, fee. */
  missing: string[];
}

/** A matched woman, for "Record an appointment" (Stage 7a). */
export interface MatchedItem {
  pilotId: string;
  doctorName: string;
  /** Her journey step: "matched", "booked", "attended", ... */
  step: string;
  /** Her next booked appointment, "Thu 7 Jan 18:00 · first", or null. */
  next: string | null;
  /** Her doctor has an address for the new appointment email (TP47). */
  doctorEmail: boolean;
}

export interface MatchingScreen {
  queue: MatchQueueItem[];
  doctors: MatchDoctorItem[];
  matched: MatchedItem[];
}

export type MatchResult =
  | { ok: true; pilotId: string; doctorName: string }
  | { ok: false; error: "notWaiting" | "notFound" | "doctor" | "doctorIncomplete" | "noEmail" | "failed" };

export interface FunnelScreen {
  funnel: import("@/lib/domain/funnel").WeeklyFunnel;
  h1: import("@/lib/domain/funnel").H1Table;
}

/** One doctor-panel application on /admin/doctors (from web.exhibition_signups). */
export interface DoctorApplicationListItem {
  id: string;
  created_at: string;
  name: string;
  hpcsa: string;
  training: string;
  languages: string[];
}

/** Stage 7c: "View answers" on /admin/doctors. Her profile and her onboarding row (null before a link was sent). */
export interface DoctorOnboardingAnswers {
  doctor: DoctorRow;
  onboarding: DoctorOnboardingRow | null;
  /** The extra questions she chose, as she saw them on her page (from the content list and the locale). */
  extraTitles: string[];
}

/** Stage 7c: what the onboarding page at /d/welcome/[token] starts from. Fees are text, as typed. */
export interface OnboardingFormModel {
  surname: string;
  initials: string;
  photoUrl: string | null;
  about: AboutAnswers;
  appointments: AppointmentAnswers;
  fees: { feeFirst: string; feeFollowUp: string; feeQuick: string; claimsHelp: boolean | null };
  before: BeforeAnswers;
  agreements: Record<Agreement, boolean>;
  agreedAt: Record<Agreement, string | null>;
  status: OnboardingStatus;
  done: OnboardingSection[];
}

/** One POPIA request on /admin/data-requests. */
export interface AdminDataRequest {
  id: string;
  kind: "copy" | "correct" | "delete" | "object";
  /** SAST day it arrived (YYYY-MM-DD). */
  receivedOn: string;
  /** 30 days on: the last day to answer. */
  answerBy: string;
  /** Her account's email, to reply to; null once the account is gone. */
  email: string | null;
  closedAt: string | null;
}

export type CloseDataRequestResult = { ok: true } | { ok: false; error: "invalid" | "notOpen" | "failed" };
