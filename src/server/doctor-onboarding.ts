/**
 * Doctor onboarding (Stage 7c), the application side. Server only; not a
 * Server Action. Doctors are not users: the team sends each doctor a private
 * link, /d/welcome/[token], and everything she does starts from that token.
 *
 * - The token is 32 random bytes in hex; only its SHA-256 is stored. A link
 *   works for 30 days; sending a new one cancels the old one at once.
 * - Her requests run on the app role through `withOnboardingLink`: RLS lets
 *   the link read and change her one profile and onboarding row while the link
 *   is live and she is not yet live (migration 0020).
 * - The link email goes through the outbox. While EMAIL_TEST_TO is set
 *   (staging), it goes to that address instead of the doctor.
 *
 * Nothing here is logged but short error codes: no names, no answers.
 */
import { createHash, randomBytes } from "node:crypto";
import type { AttemptPolicy } from "@/lib/domain/attempt-limit";
import {
  agreementTimes,
  allAgreed,
  doctorSurname,
  isOnboardingSection,
  onboardingLinkExpiry,
  sanitiseAbout,
  sanitiseAgreements,
  sanitiseAppointments,
  sanitiseBefore,
  sanitiseFees,
  statusAfterSave,
  withSectionDone,
  HOURS,
  ONBOARDING_SECTIONS,
  type Agreement,
  type OnboardingIssue,
  type OnboardingSection,
  type OnboardingStatus,
} from "@/lib/domain/doctor-onboarding";
import { sastDay } from "@/lib/domain/member-dates";
import { clientIpFrom } from "@/lib/domain/signin";
import { sanitiseExtraChoice } from "@/lib/domain/extra-questions";
import type { DoctorOnboardingRow, DoctorRow } from "@/lib/types/database";
import type { OnboardingFormModel } from "@/lib/types/models";
import {
  cancelOnboardingLinks,
  ensureOnboardingRow,
  insertOnboardingLink,
  linkDoctorProfile,
  markOnboardingSent,
  onboardingFor,
  onboardingLinkDoctor,
  updateLinkProfile,
  updateOnboarding,
  type OnboardingPatch,
  type ProfilePatch,
} from "@/server/data/doctor-onboarding";
import { doctorById, doctorContact } from "@/server/data/doctors";
import type { Db } from "@/server/db/pool";
import { withOnboardingLink, withService } from "@/server/db/withUser";
import { storeDoctorPhoto, type PhotoResult } from "@/server/doctor-photos";
import { alertOnboardingSubmitted, type AlertDeps } from "@/server/pilot-alerts";
import { dispatchEmails, emailContext, queueEmail, testRecipients } from "@/server/email";
import { createIpLimiter } from "@/server/ip-limit";
import type { ServiceRunner } from "@/server/journey-events";

const TOKEN = /^[0-9a-f]{64}$/;

export function isOnboardingToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN.test(value);
}

export function newOnboardingToken(): string {
  return randomBytes(32).toString("hex");
}

/** What the database stores and matches: the token's SHA-256, in hex. */
export function onboardingTokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function onboardingUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/d/welcome/${token}`;
}

/** /d/welcome/ pages, saves and photo uploads, per IP address: 120 requests in 15 minutes. */
export const ONBOARDING_POLICY: AttemptPolicy = { max: 120, windowMs: 15 * 60_000 };
export const onboardingLimiter = createIpLimiter(ONBOARDING_POLICY);

/** False means "too many requests from this address". */
export function onboardingAllowed(forwardedFor: string | null): boolean {
  return onboardingLimiter.allow(clientIpFrom(forwardedFor));
}

// ── The team sends the link ──────────────────────────────────────

export type SendResult =
  | { ok: true; to: "doctor" | "test"; expiresAt: string }
  | { ok: false; error: "noDoctor" | "live" | "noEmail" | "failed" };

/** Where the link email goes: EMAIL_TEST_TO while it is set (staging), otherwise the doctor's own address. */
export function onboardingRecipient(doctorEmail: string | null, testTo: string | undefined = process.env.EMAIL_TEST_TO): { to: string; kind: "doctor" | "test" } | null {
  const extra = testRecipients(testTo).extra;
  if (extra) return { to: extra, kind: "test" };
  return doctorEmail ? { to: doctorEmail, kind: "doctor" } : null;
}

/**
 * A new private link for this doctor, emailed to her. In one transaction: her
 * onboarding row, every older link cancelled, the new link (its hash only),
 * Sent, and the email in the outbox. Then the email is sent.
 */
export async function sendOnboardingLink(
  input: { doctorId: string; adminId: string | null },
  deps: { service?: ServiceRunner; now?: Date; testTo?: string; dispatch?: (opts: { key: string }) => Promise<unknown> } = {},
): Promise<SendResult> {
  const service = deps.service ?? withService;
  const now = deps.now ?? new Date();
  let key: string | null = null;
  let result: SendResult;
  try {
    result = await service(async (db): Promise<SendResult> => {
      const doctor = await doctorById(db, input.doctorId);
      if (!doctor) return { ok: false, error: "noDoctor" };
      if (doctor.published) return { ok: false, error: "live" };
      const contact = await doctorContact(db, doctor.id);
      const recipient = onboardingRecipient(contact?.appointment_email ?? null, deps.testTo ?? process.env.EMAIL_TEST_TO);
      if (!recipient) return { ok: false, error: "noEmail" };

      await ensureOnboardingRow(db, doctor.id);
      await cancelOnboardingLinks(db, doctor.id, now);
      const token = newOnboardingToken();
      const expires = onboardingLinkExpiry(now);
      const link = await insertOnboardingLink(db, {
        doctor_id: doctor.id,
        token_hash: onboardingTokenHash(token),
        created_at: now,
        expires_at: expires,
        created_by: input.adminId,
      });
      await markOnboardingSent(db, doctor.id, now);
      key = `doctor-onboarding:${link.id}`;
      await queueEmail(db, {
        key,
        template: "doctor-onboarding",
        lang: "en",
        to: recipient.to,
        params: {
          doctorName: doctorSurname(doctor.name),
          onboardingUrl: onboardingUrl(emailContext().origin, token),
          expiresOn: sastDay(expires),
        },
      });
      return { ok: true, to: recipient.kind, expiresAt: expires.toISOString() };
    });
  } catch (error) {
    console.error(`[onboarding] send failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
  if (result.ok && key) {
    const dispatch = deps.dispatch ?? ((opts: { key: string }) => dispatchEmails(opts));
    await dispatch({ key }).catch(() => console.error("[onboarding] dispatch deferred"));
  }
  return result;
}

// ── The doctor's own link ────────────────────────────────────────

export interface OnboardingScreen {
  doctor: DoctorRow;
  onboarding: DoctorOnboardingRow;
}

async function screenOn(db: Db): Promise<OnboardingScreen | null> {
  const id = await onboardingLinkDoctor(db);
  if (!id) return null;
  const [doctor, onboarding] = await Promise.all([linkDoctorProfile(db, id), onboardingFor(db, id)]);
  return doctor && onboarding ? { doctor, onboarding } : null;
}

/** Her profile and answers, or null when the link is wrong, cancelled, expired, or she is live. */
export async function openOnboarding(token: unknown): Promise<OnboardingScreen | null> {
  if (!isOnboardingToken(token)) return null;
  return withOnboardingLink(onboardingTokenHash(token), screenOn);
}

function initialsOf(name: string): string {
  return name
    .replace(/^dr\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

/** What the page starts from: her profile and her answers so far. */
export function onboardingFormModel(s: OnboardingScreen): OnboardingFormModel {
  const { doctor: d, onboarding: o } = s;
  const agreedAt = agreedOf(o);
  const fee = (n: number | null) => (n === null ? "" : String(n));
  return {
    surname: doctorSurname(d.name),
    initials: initialsOf(d.name),
    photoUrl: d.photo_url,
    about: {
      name: d.name,
      practiceName: o.practice_name ?? "",
      town: d.town ?? "",
      hpcsa: o.hpcsa_number ?? "",
      languages: d.languages ?? [],
      bio: d.bio ?? "",
    },
    appointments: {
      bookingMode: o.booking_mode,
      bookingUrl: o.booking_mode === "own" ? d.booking_url ?? "" : "",
      bookingUrlQuick: o.booking_mode === "own" ? d.booking_url_quick ?? "" : "",
      video: o.video_platform,
      videoOther: o.video_other ?? "",
      hours: HOURS.filter((h) => o.hours.includes(h)),
    },
    fees: { feeFirst: fee(o.fee_first), feeFollowUp: fee(o.fee_follow_up), feeQuick: fee(o.fee_quick), claimsHelp: o.claims_help },
    before: { extras: sanitiseExtraChoice(o.extra_questions), note: o.note ?? "" },
    agreements: {
      recording: Boolean(agreedAt.recording),
      cover: Boolean(agreedAt.cover),
      training: Boolean(agreedAt.training),
      notes: Boolean(agreedAt.notes),
    },
    agreedAt,
    status: o.status,
    done: ONBOARDING_SECTIONS.filter((x) => o.sections_done.includes(x)),
  };
}

export type SaveResult =
  | { ok: true; status: OnboardingStatus; done: OnboardingSection[]; agreedAt: Record<Agreement, string | null> }
  | { ok: false; error: "gone" | "issues" | "agreements" | "failed"; issues?: OnboardingIssue[] };

function agreedOf(o: DoctorOnboardingRow): Record<Agreement, string | null> {
  return {
    recording: o.agreed_recording_at,
    cover: o.agreed_cover_at,
    training: o.agreed_training_at,
    notes: o.agreed_notes_at,
  };
}

type Changes = { ok: true; profile: ProfilePatch; onboarding: OnboardingPatch } | { ok: false; issues: OnboardingIssue[] };

/** What one section changes, on her profile and on her onboarding row. */
function changesFor(section: OnboardingSection, raw: unknown, s: OnboardingScreen, now: Date): Changes {
  const profile: ProfilePatch = {};
  const onboarding: OnboardingPatch = {};
  switch (section) {
    case "about": {
      const c = sanitiseAbout(raw);
      if (!c.ok) return c;
      // Her name may not be emptied: the team entered it.
      if (c.value.name) profile.name = c.value.name;
      profile.town = c.value.town || null;
      profile.languages = c.value.languages;
      profile.bio = c.value.bio || null;
      onboarding.practice_name = c.value.practiceName || null;
      onboarding.hpcsa_number = c.value.hpcsa || null;
      break;
    }
    case "appointments": {
      const c = sanitiseAppointments(raw);
      if (!c.ok) return c;
      const v = c.value;
      onboarding.booking_mode = v.bookingMode;
      onboarding.video_platform = v.video;
      onboarding.video_other = v.videoOther || null;
      onboarding.hours = v.hours;
      profile.uses_teams = v.video === "teams" || v.video === "teams_help";
      if (v.bookingMode === "own") {
        profile.booking_url = v.bookingUrl || null;
        profile.booking_url_quick = v.bookingUrlQuick || null;
      } else if (v.bookingMode === "mandi" && s.onboarding.booking_mode === "own") {
        // Her own links go; the team sets up her Mandi calendar.
        profile.booking_url = null;
        profile.booking_url_quick = null;
      }
      break;
    }
    case "fees": {
      const c = sanitiseFees(raw);
      if (!c.ok) return c;
      onboarding.fee_first = c.value.feeFirst;
      onboarding.fee_follow_up = c.value.feeFollowUp;
      onboarding.fee_quick = c.value.feeQuick;
      onboarding.claims_help = c.value.claimsHelp;
      break;
    }
    case "before": {
      const c = sanitiseBefore(raw);
      if (!c.ok) return c;
      onboarding.extra_questions = c.value.extras;
      onboarding.note = c.value.note || null;
      break;
    }
    case "agreements": {
      // Once submitted, the agreements stand as ticked.
      if (s.onboarding.status === "submitted") break;
      const c = sanitiseAgreements(raw);
      if (!c.ok) return c;
      const times = agreementTimes(c.value, agreedOf(s.onboarding), now);
      onboarding.agreed_recording_at = times.recording;
      onboarding.agreed_cover_at = times.cover;
      onboarding.agreed_training_at = times.training;
      onboarding.agreed_notes_at = times.notes;
      break;
    }
  }
  return { ok: true, profile, onboarding };
}

/** "Save and continue": saves one section. Nothing is required. */
export async function saveOnboardingSection(token: unknown, section: unknown, raw: unknown, now: Date = new Date()): Promise<SaveResult> {
  if (!isOnboardingToken(token)) return { ok: false, error: "gone" };
  if (!isOnboardingSection(section)) return { ok: false, error: "failed" };
  try {
    return await withOnboardingLink(onboardingTokenHash(token), async (db): Promise<SaveResult> => {
      const s = await screenOn(db);
      if (!s) return { ok: false, error: "gone" };
      const changes = changesFor(section, raw, s, now);
      if (!changes.ok) return { ok: false, error: "issues", issues: changes.issues };
      const status = statusAfterSave(s.onboarding.status);
      const done = withSectionDone(s.onboarding.sections_done, section);
      await updateLinkProfile(db, s.doctor.id, changes.profile);
      await updateOnboarding(db, s.doctor.id, {
        ...changes.onboarding,
        status,
        sections_done: done,
        started_at: s.onboarding.started_at ?? now.toISOString(),
      });
      const after = await onboardingFor(db, s.doctor.id);
      return { ok: true, status, done, agreedAt: after ? agreedOf(after) : agreedOf(s.onboarding) };
    });
  } catch (error) {
    console.error(`[onboarding] save failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
}

/**
 * "Submit to Mandi": saves the agreements; refused unless all four are ticked.
 * The first submission posts "A doctor has submitted onboarding. Dr
 * [Surname]." to #pilot-alerts (PILOT_ALERTS_ENABLED); a failed alert never
 * fails the submission.
 */
export async function submitOnboarding(
  token: unknown,
  raw: unknown,
  now: Date = new Date(),
  alertDeps: AlertDeps = {},
): Promise<SaveResult> {
  if (!isOnboardingToken(token)) return { ok: false, error: "gone" };
  const ticked = sanitiseAgreements(raw);
  if (!ticked.ok) return { ok: false, error: "agreements" };
  let firstSubmit: string | null = null;
  let result: SaveResult;
  try {
    result = await withOnboardingLink(onboardingTokenHash(token), async (db): Promise<SaveResult> => {
      const s = await screenOn(db);
      if (!s) return { ok: false, error: "gone" };
      const times = s.onboarding.status === "submitted" ? agreedOf(s.onboarding) : agreementTimes(ticked.value, agreedOf(s.onboarding), now);
      if (!allAgreed(times)) return { ok: false, error: "agreements" };
      const done = withSectionDone(s.onboarding.sections_done, "agreements");
      await updateOnboarding(db, s.doctor.id, {
        agreed_recording_at: times.recording,
        agreed_cover_at: times.cover,
        agreed_training_at: times.training,
        agreed_notes_at: times.notes,
        status: "submitted",
        sections_done: done,
        started_at: s.onboarding.started_at ?? now.toISOString(),
        submitted_at: s.onboarding.submitted_at ?? now.toISOString(),
      });
      if (s.onboarding.status !== "submitted") firstSubmit = s.doctor.id;
      return { ok: true, status: "submitted", done, agreedAt: times };
    });
  } catch (error) {
    console.error(`[onboarding] submit failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
  // After the commit, so the alert never names a submission that rolled back.
  if (firstSubmit) await alertOnboardingSubmitted(firstSubmit, alertDeps);
  return result;
}

/** Her photo: checked, stored, then put on her profile (the link is checked before and after). */
export async function uploadOnboardingPhoto(token: unknown, file: unknown): Promise<PhotoResult | { ok: false; error: "gone" }> {
  if (!isOnboardingToken(token)) return { ok: false, error: "gone" };
  const hash = onboardingTokenHash(token);
  const live = await withOnboardingLink(hash, onboardingLinkDoctor);
  if (!live) return { ok: false, error: "gone" };
  const stored = await storeDoctorPhoto(file);
  if (!stored.ok) return stored;
  try {
    const n = await withOnboardingLink(hash, async (db) => {
      const id = await onboardingLinkDoctor(db);
      return id ? updateLinkProfile(db, id, { photo_url: stored.url }) : 0;
    });
    return n === 1 ? stored : { ok: false, error: "gone" };
  } catch (error) {
    console.error(`[onboarding] photo save failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
}
