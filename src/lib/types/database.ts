/**
 * Database row types — mirror `supabase/schema.sql` (Pass B).
 *
 * Hand-written because the Supabase project is not yet provisioned. Once it is,
 * regenerate precisely with:
 *   npx supabase gen types typescript --project-id <id> > src/lib/types/database.ts
 *
 * This is the SINGLE source of truth for table shapes. Never redefine row types
 * inside components, pages, or the data layer — import them from here.
 */

import type { ConsentCode } from "@/lib/domain/consent";
import type { EmailLanguage, EmailTemplate } from "@/lib/domain/email-templates";
import type { JourneyStep } from "@/lib/domain/journey";
import type { ContactChannel, PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

// ── Enum-like string unions (mirror CHECK constraints) ───────────
export type UserRole = "member" | "clinician" | "admin" | "superadmin";
export type ContentType = "article" | "video" | "podcast";
export type ReviewStatus = "draft" | "in_review" | "approved";
export type ScoreBand = "mild" | "moderate" | "significant";
export type Persona =
  | "sally" | "olga" | "vicky" | "nelly" | "nina" | "retha" | "colleen";
/** Legacy questionnaire-derived symptom domains. Used by Phase 1–20 logs
 *  AND by per-user analytics (admin EngagementHeatmap). Kept for backward
 *  compatibility so existing rows still type-check. */
export type SymptomDomain =
  | "mind-cognition" | "mood" | "nervous-system" | "body"
  | "urogenital" | "other" | "quality-of-life";

/** Phase 21: the concrete day-to-day symptoms /my-journey logs against
 *  the same `symptom_logs.domain` column. The column has had its CHECK
 *  constraint dropped (see supabase/schema.sql), so both old and new
 *  values coexist on the same column. */
export type TrackerSymptom =
  | "hot-flushes"
  | "sleep"
  | "mood"
  | "brain-fog"
  | "vaginal-discomfort"
  | "joint-pain"
  | "anxiety"
  | "energy";
export type EventFormat = "inperson" | "online";
export type ClinicFormat = "online" | "inperson" | "both";
export type StoryStatus = "pending" | "approved" | "rejected";
export type EventStatus = "pending" | "approved" | "published";
export type CheckinType = "6week" | "3month";
export type RiskBand = "low" | "moderate" | "high";
export type FeedbackRating = "yes" | "mostly" | "not-quite";

// ── Table rows ───────────────────────────────────────────────────
export interface LanguageRow {
  code: string;
  name: string;
  native_name: string;
  enabled: boolean;
  sort_order: number;
}

export interface SessionRow {
  id: string;
  created_at: string;
  language_code: string | null;
  popia_consent: boolean;
  popia_consent_at: string | null;
}

export type AgeBand =
  | "20-29"
  | "30-39"
  | "40-44"
  | "45-49"
  | "50-54"
  | "55-59"
  | "60plus"
  | "none";

export interface ExhibitionSignupRow {
  id: string;
  created_at: string;
  email: string;
  whatsapp: string | null;
  age_band: AgeBand | null;
  language_code: string | null;
  meno_score: number | null;
  score_band: ScoreBand | null;
  answers: Record<string, unknown> | null;
  consent: boolean;
  marketing_opt_in: boolean;
  source: string;
}

export interface UserRow {
  id: string;
  email: string | null;
  language_code: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface QuestionnaireResponseRow {
  id: string;
  session_id: string | null;
  user_id: string | null;
  language_code: string | null;
  answers: Record<string, unknown> | null;
  meno_score: number | null;
  score_band: ScoreBand | null;
  persona: Persona | null;
  self_harm_flag: boolean;
  colleen_flag: boolean;
  top_domains: string[] | null;
  completed_at: string;
}

export interface ContentRow {
  id: string;
  type: ContentType | null;
  symptom_tags: string[] | null;
  persona_tags: string[] | null;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContentTranslationRow {
  id: string;
  content_id: string;
  language_code: string;
  title: string;
  description: string | null;
  url: string | null;
  review_status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface ClinicRow {
  id: string;
  name: string;
  practice: string | null;
  province: string | null;
  languages: string[] | null;
  format: ClinicFormat | null;
  contact: string | null;
  booking_url: string | null;
  hrt_friendly: boolean;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface DoctorRow {
  id: string;
  name: string;
  practice: string | null;
  photo_url: string | null;
  bio: string | null;
  languages: string[] | null;
  booking_url: string | null;
  published: boolean;
  /** Where she is based, for matching and TP37 (0014). */
  town: string | null;
  /** Two sentences in her own words, for TP37 (0014). */
  intro: string | null;
  /** Her first-consult fee range in rand (0014). */
  fee_from: number | null;
  fee_to: number | null;
  /** The 15-minute booking link, https (0019). booking_url is the first-appointment link. */
  booking_url_quick: string | null;
  /** The doctor meets online on Teams: her "How to join" card shows (0019). */
  uses_teams: boolean;
  created_at: string;
  updated_at: string;
}

/** web.doctor_onboarding (0020): admin, service, and the doctor's own onboarding link. Never public. */
export interface DoctorOnboardingRow {
  doctor_id: string;
  status: "not_sent" | "sent" | "started" | "submitted";
  practice_name: string | null;
  hpcsa_number: string | null;
  booking_mode: "mandi" | "own" | null;
  video_platform: "teams" | "teams_help" | "other" | null;
  video_other: string | null;
  hours: string[];
  fee_first: number | null;
  fee_follow_up: number | null;
  fee_quick: number | null;
  claims_help: boolean | null;
  /** Ids from src/lib/domain/extra-questions.ts. */
  extra_questions: string[];
  /** Her note to the Mandi team, not to women. */
  note: string | null;
  agreed_recording_at: string | null;
  agreed_cover_at: string | null;
  agreed_training_at: string | null;
  agreed_notes_at: string | null;
  sections_done: string[];
  sent_at: string | null;
  started_at: string | null;
  submitted_at: string | null;
  updated_at: string;
}

/** web.doctor_onboarding_links (0020): only the token's SHA-256. Service role only. */
export interface DoctorOnboardingLinkRow {
  id: string;
  doctor_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  cancelled_at: string | null;
  created_by: string | null;
}

/** web.doctor_contacts (0019): admin and service only, never public. */
export interface DoctorContactRow {
  doctor_id: string;
  /** Where the new appointment email (TP47) goes. */
  appointment_email: string | null;
  updated_at: string;
}

export interface StoryRow {
  id: string;
  session_id: string | null;
  user_id: string | null;
  content: string;
  author_name: string | null;
  language_code: string | null;
  symptom_tags: string[] | null;
  consent: boolean;
  status: StoryStatus;
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: string;
  date: string | null;
  location: string | null;
  online_url: string | null;
  host: string | null;
  free: boolean;
  cost: string | null;
  format: EventFormat | null;
  type: string | null;
  province: string | null;
  registration_url: string | null;
  status: EventStatus;
  created_at: string;
  updated_at: string;
}

export interface EventTranslationRow {
  id: string;
  event_id: string;
  language_code: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoadmapFeedbackRow {
  id: string;
  session_id: string | null;
  feels_right: FeedbackRating | null;
  missing_content: string | null;
  created_at: string;
}

export interface CheckinRow {
  id: string;
  user_id: string | null;
  type: CheckinType | null;
  original_response_id: string | null;
  new_response_id: string | null;
  action_taken: string | null;
  open_response: string | null;
  completed_at: string | null;
}

export interface SymptomLogRow {
  id: string;
  user_id: string | null;
  logged_date: string;
  /** Phase 21: was `SymptomDomain | null`. Loosened to `string | null`
   *  to accept both the legacy `SymptomDomain` values and the new
   *  `TrackerSymptom` values now that /my-journey writes the new ones. */
  domain: string | null;
  score: number | null;
  created_at: string;
}

export interface ClinicalScreeningRow {
  id: string;
  clinician_id: string | null;
  patient_reference: string | null;
  language_code: string | null;
  answers: Record<string, unknown> | null;
  score: number | null;
  risk_band: RiskBand | null;
  referral_recommended: boolean;
  clinician_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PopiaDeletionLogRow {
  id: string;
  deleted_at: string;
  user_email: string | null;
  deleted_by: string | null;
}

export type EngagementEventType =
  | "doctor_view"
  | "doctor_book_click"
  | "content_view"
  | "content_link_click"
  | "event_view"
  | "event_rsvp_click";

export interface EngagementEventRow {
  id: number;
  created_at: string;
  event_type: EngagementEventType;
  user_id: string | null;
  session_id: string | null;
  target_id: string | null;
  meta: Record<string, unknown> | null;
}

/** Admin-action audit log. Service-role inserts only; superadmin (AAL2)
 *  reads. `user_view` is the high-volume POPIA-trail action — fires on
 *  every /admin/users/[id] open. `story_create` / `event_create` fire
 *  when an admin authors content directly (Phase 20). */
export type AdminAuditAction =
  | "role_change"
  | "user_invite"
  | "user_delete"
  | "user_view"
  | "story_create"
  | "story_status"
  | "event_create"
  | "event_status"
  | "content_publish"
  | "content_translation_upsert"
  | "clinic_save"
  | "doctor_save"
  /** scripts/staging-reset.mjs: one row, the counts it deleted. */
  | "staging_reset";

export interface AdminAuditLogRow {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  action: AdminAuditAction;
  target_id: string | null;
  meta: Record<string, unknown> | null;
}

/** DB-0005 / DB-0006: care.consultations. Retired in Stage 7a (no code reads it); the table is kept until its rows are reviewed. */
export interface ConsultationRow {
  id: string;
  user_id: string | null;
  doctor_name: string | null;
  appointment_at: string | null;
  status: string;
  recording_required: boolean;
  recording_consent: boolean;
  intake: unknown;
  attended: string | null;
  read_summary: string | null;
  changed: string[] | null;
  treatment: unknown;
  referral: string | null;
  follow_up_at: string | null;
  fee_cents: number | null;
  usefulness: number | null;
  outcome_at: string | null;
  created_at: string;
}

// ── DB-0003 / DB-0007: questionnaire runs, consent ledger, research ──

/** web.questionnaire_runs */
export interface QuestionnaireRunRow {
  id: string;
  user_id: string | null;
  version_id: string;
  status: "in_progress" | "submitted" | "abandoned";
  /** SHA-256 of her resume token (DB-0018); the token itself is never stored. */
  resume_token_hash: Buffer | null;
  started_at: string;
  submitted_at: string | null;
  created_at: string;
  visitor_id: string | null;
  source: Source | null;
}

/** care.consent_records (append-only) */
export interface ConsentRecordRow {
  id: string;
  user_id: string | null;
  run_id: string | null;
  consent_code: ConsentCode;
  action: "granted" | "withdrawn";
  wording_version: string;
  wording_hash: string;
  ip_hash: string | null;
  ua_hash: string | null;
  recorded_at: string;
  visitor_id: string | null;
  language_code: string | null;
  /** C5 only: how she may be contacted (0012_joining). */
  channels: ContactChannel[] | null;
}

/** research.visitors — pseudonymous; service role only. */
export interface VisitorRow {
  visitor_id: string;
  price_group: PriceGroup;
  source: Source;
  landing_path: string | null;
  landing_host: string | null;
  first_seen_at: string;
  /** Her account, once she has made one after paying (0012_joining). */
  user_id: string | null;
  /** What matters most to her right now (TP34). */
  paid_reason: PaidReason | null;
  paid_reason_at: string | null;
  /** Her pilot number, set when her payment is first recorded (0014). Shown as P-0142. */
  pilot_no: number | null;
}

/** web.member_contact — her optional cellphone (E.164, +27). */
export interface MemberContactRow {
  user_id: string;
  phone: string | null;
  updated_at: string;
}

/** research.journey_events — service role only. */
export interface JourneyEventRow {
  id: number;
  visitor_id: string;
  from_step: JourneyStep | null;
  step: JourneyStep;
  price_group: PriceGroup;
  meta: Record<string, unknown>;
  occurred_at: string;
}

export type EmailOutboxStatus = "pending" | "sending" | "sent" | "failed";

/** web.email_outbox — app role may insert a pending row only; service role does the rest. */
export interface EmailOutboxRow {
  id: number;
  idempotency_key: string;
  template: EmailTemplate;
  language_code: EmailLanguage;
  /** Cleared once the row is sent or has finally failed. */
  to_address: string | null;
  /**
   * The template's allowlisted fields (src/lib/domain/email-fields.ts), never
   * health data. Cleared with the address. Never logged.
   */
  params: Record<string, string> | null;
  status: EmailOutboxStatus;
  attempts: number;
  /** AWS error code only, never the message. */
  last_error: string | null;
  provider_message_id: string | null;
  created_at: string;
  claimed_at: string | null;
  sent_at: string | null;
}

/**
 * web.email_attachments (0011): the results PDF while its email waits. Health
 * data: deleted by a trigger once the email is sent or finally fails.
 */
export interface EmailAttachmentRow {
  idempotency_key: string;
  position: number;
  filename: string;
  content_type: "application/pdf";
  content: Buffer;
  created_at: string;
}

export type JobRunResult = "running" | "ok" | "error";

/** web.job_runs — service role only. */
export interface JobRunRow {
  id: number;
  job: string;
  result: JobRunResult;
  detail: Record<string, unknown>;
  started_at: string;
  finished_at: string | null;
}

/**
 * web.payment_webhook_inbox — service role only. One row per signed provider
 * event, unique by (provider, event_id). `summary` holds only the reference,
 * status, amount, plan and pilot visitor id: never her email or card.
 */
export interface PaymentInboxRow {
  id: number;
  provider: "paystack" | "peach";
  event_id: string;
  event_type: string;
  reference: string | null;
  summary: Record<string, unknown>;
  received_at: string;
  claimed_at: string | null;
  attempts: number;
  processed_at: string | null;
  /** A short code: "paid", "payment_failed", "ignored", "no_visitor", … */
  result: string | null;
}

export type PilotAlertStatus = "pending" | "sending" | "sent" | "failed";

/**
 * web.pilot_alerts (0014) — service role only. One team alert for
 * #pilot-alerts, queued once by key. The text carries a pilot ID and an
 * event only (src/lib/domain/alerts.ts).
 */
export interface PilotAlertRow {
  id: number;
  idempotency_key: string;
  text: string;
  status: PilotAlertStatus;
  attempts: number;
  /** A short code only. */
  last_error: string | null;
  created_at: string;
  claimed_at: string | null;
  sent_at: string | null;
}

// ── Stage 8a, the member area (0017_member_area) ──────────────────

/** care.diary_entries: one row per day per item (TP25). */
export interface DiaryEntryRow {
  id: string;
  user_id: string;
  /** "2026-12-14" (SAST day). */
  entry_date: string;
  /** "mood", "energy", "sleep", or a question id such as "q29". */
  item: string;
  /** 0–3: the index of the pill she chose. */
  value: number;
  created_at: string;
  updated_at: string;
}

/** web.lesson_progress (TP26). */
export interface LessonProgressRow {
  user_id: string;
  lesson_id: string;
  done_at: string;
}

/** care.data_requests (TP72). No FK on user_id: the request outlives the account. */
export interface DataRequestRow {
  id: string;
  user_id: string | null;
  kind: "copy" | "correct" | "delete" | "object";
  details: string | null;
  received_at: string;
  /** The SAST day it arrived. */
  received_on: string;
  closed_at: string | null;
  alerted_at: string | null;
}

/** web.member_subscriptions (TP64b). Service role only. */
export interface MemberSubscriptionRow {
  provider: "paystack" | "peach";
  customer_code: string;
  visitor_id: string | null;
  subscription_code: string | null;
  next_payment_at: string | null;
  updated_at: string;
}

// ── DB-0019: Stage 7a, her doctor and the doctor's side ─────────────

export type AppointmentKind = "first" | "follow_up" | "quick";
export type AppointmentSource = "manual" | "calendly" | "outcome";
export type AppointmentStatus = "booked" | "attended" | "no_show" | "rescheduled" | "cancelled";

/** care.appointments */
export interface AppointmentRow {
  id: string;
  user_id: string;
  visitor_id: string;
  doctor_id: string;
  kind: AppointmentKind;
  starts_at: string;
  source: AppointmentSource;
  status: AppointmentStatus;
  created_by: string | null;
  created_at: string;
}

/** care.intake_answers: "Before your consultation" (TP46). `answers` is IntakeAnswers (src/lib/domain/intake.ts). */
export interface IntakeAnswersRow {
  user_id: string;
  answers: unknown;
  sent_at: string;
  updated_at: string;
}

/** care.appointment_outcomes (TP51). Service role only. */
export interface AppointmentOutcomeRow {
  appointment_id: string;
  attended: "yes" | "no_show" | "rescheduled";
  read_summary: "before" | "during" | "no" | null;
  changed: string[];
  referred_to: "gynaecologist" | "psychiatrist_psychologist" | "other" | "none" | null;
  fee_rand: number | null;
  usefulness: number | null;
  follow_up_id: string;
  sent_at: string;
}

/** care.treatment_plan_rows (TP51): reminder timing only. Never in an email or Slack. Service role only. */
export interface TreatmentPlanRow {
  id: string;
  appointment_id: string;
  user_id: string;
  treatment: string;
  frequency: "daily" | "nightly" | "twice_week" | "every_3_4_days" | "other";
  starts_on: string | null;
  created_at: string;
}

/** care.sooner_requests (TP44b). */
export interface SoonerRequestRow {
  id: string;
  user_id: string;
  reason: "bleeding" | "side_effect" | "new_symptom" | "treatment" | "other";
  note: string | null;
  created_at: string;
}

/** care.doctor_links (TP48): only the SHA-256 of the token. Service role only. */
export interface DoctorLinkRow {
  id: string;
  user_id: string;
  visitor_id: string;
  doctor_id: string;
  token_hash: string;
  created_at: string;
  first_opened_at: string | null;
}

/** care.doctor_link_info(): what the doctor's page knows about the link. */
export interface DoctorLinkInfoRow {
  link_id: string;
  user_id: string;
  doctor_id: string;
  pilot_no: number | null;
  c3_at: string | null;
  c3_language: string | null;
  c4_at: string | null;
  first_opened_at: string | null;
}
