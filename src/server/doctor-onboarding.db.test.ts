import { createHash } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Stage 7c against the real local database (`npm run test:db`): the
 * onboarding link (7c.2, 7c.3), Live refused before submit (7c.4), and the
 * extra history questions behind DOCTOR_EXTRA_QUESTIONS_ENABLED (7c.5), the
 * #pilot-alerts post on submit (7c.7) and the medical aid line (7c.8).
 * Only the session, Next's redirect/revalidate, the email sender and the
 * Slack post are faked.
 *
 * Synthetic doctors and women only. Every row is keyed by the ids below and
 * removed after.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;

type FakeUser = { id: string; email: string; role: "member" | "admin"; mfa: boolean };
const h = vi.hoisted(() => ({ user: null as null | FakeUser, admin: null as null | FakeUser }));

vi.mock("@/server/auth", () => ({
  getSessionUser: async () => h.user,
  requireAdmin: async () => {
    if (!h.admin) throw new Error("Admin access required");
    return h.admin;
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: async () => ({ claimed: 0, sent: 0, retry: 0, failed: 0 }),
}));

import { saveDoctor } from "@/server/actions/doctors";
import { assignPilotNo } from "@/server/data/visitors";
import { withOnboardingLink, withService } from "@/server/db/withUser";
import { ensureDoctorLink } from "@/server/doctor-links";
import {
  onboardingTokenHash,
  openOnboarding,
  saveOnboardingSection,
  sendOnboardingLink,
  submitOnboarding,
} from "@/server/doctor-onboarding";
import { openDoctorSummary } from "@/server/doctor-side";
import { doctorScreen, saveHerIntake } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import type { DoctorInput } from "@/server/data/doctors";
import type { Alert, AlertResult, Alerts } from "@/server/integrations/alerts";

class FakeAlerts implements Alerts {
  posted: string[] = [];
  async post(alert: Alert): Promise<AlertResult> {
    this.posted.push(alert.text);
    return { ok: true };
  }
}

const id = (n: number) => `7c7c7c7c-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NEW_DOCTOR = id(901);
const LIVE_DOCTOR = id(902);
const V = id(1);
const U = id(11);
const ADMIN = id(12);
const TEST_INBOX = "onboarding-7c@example.test";
const noDispatch = async () => undefined;

async function cleanUp(owner: Client) {
  await owner.query(`delete from web.pilot_alerts where idempotency_key = any($1)`, [
    [NEW_DOCTOR, LIVE_DOCTOR].map((d) => `onboarding-submitted:${d}`),
  ]);
  await owner.query(`delete from web.email_outbox where template = 'doctor-onboarding' and to_address = $1`, [TEST_INBOX]);
  await owner.query(`delete from web.doctor_onboarding_links where doctor_id = any($1)`, [[NEW_DOCTOR, LIVE_DOCTOR]]);
  await owner.query(`delete from web.doctor_onboarding where doctor_id = any($1)`, [[NEW_DOCTOR, LIVE_DOCTOR]]);
  await owner.query(`delete from care.intake_answers where user_id = $1`, [U]);
  await owner.query(`delete from care.doctor_links where user_id = $1`, [U]);
  await owner.query("begin");
  await owner.query("set local session_replication_role = replica");
  await owner.query(`delete from care.consent_records where visitor_id = $1 or user_id = $2`, [V, U]);
  await owner.query("commit");
  await owner.query(`delete from research.journey_events where visitor_id = $1`, [V]);
  await owner.query(`delete from research.visitors where visitor_id = $1`, [V]);
  await owner.query(`delete from web.doctor_contacts where doctor_id = any($1)`, [[NEW_DOCTOR, LIVE_DOCTOR]]);
  await owner.query(`delete from web.doctor_profiles where id = any($1)`, [[NEW_DOCTOR, LIVE_DOCTOR]]);
  await owner.query(`delete from web.users where id = any($1)`, [[U, ADMIN]]);
}

/** The token from the queued email's link: the only place it exists. */
async function tokenFromOutbox(owner: Client): Promise<string> {
  const mail = await owner.query(
    `select params from web.email_outbox where template = 'doctor-onboarding' and to_address = $1 order by id desc limit 1`,
    [TEST_INBOX],
  );
  const url = String(mail.rows[0]?.params?.onboardingUrl ?? "");
  const m = /\/d\/welcome\/([0-9a-f]{64})$/.exec(url);
  if (!m) throw new Error("no onboarding link queued");
  return m[1];
}

const FILLED_PROFILE = (published: boolean): DoctorInput => ({
  name: "Dr Anna Onboarding",
  practice: null,
  photo_url: null,
  bio: "Twenty years in general practice.",
  languages: ["English", "Afrikaans"],
  booking_url: "https://book.example.co.za/anna/30",
  published,
  town: "Paarl",
  intro: null,
  fee_from: null,
  fee_to: null,
  booking_url_quick: "https://book.example.co.za/anna/15",
  uses_teams: true,
});

describe.skipIf(!ownerUrl)("Stage 7c doctor onboarding", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;
  let first = "";
  let second = "";

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("SESSION_SECRET", process.env.SESSION_SECRET || "7c-test-secret-7c-test-secret-7c-test-secret");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);

    await owner.query(
      `insert into web.users (id, email, role, language_code) values ($1, '7c-her@example.test', 'member', 'en'), ($2, '7c-admin@example.test', 'admin', 'en')`,
      [U, ADMIN],
    );
    await owner.query(
      `insert into web.doctor_profiles (id, name, published) values ($1, 'Dr Anna Onboarding', false), ($2, 'Dr Lindiwe Livedoctor', true)`,
      [NEW_DOCTOR, LIVE_DOCTOR],
    );
    await owner.query(`insert into web.doctor_contacts (doctor_id, appointment_email) values ($1, 'anna-7c@example.test')`, [NEW_DOCTOR]);
    h.admin = { id: ADMIN, email: "7c-admin@example.test", role: "admin", mfa: true };
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
  });

  it("7c.2: sends a link through the outbox, to EMAIL_TEST_TO on staging, storing only its hash", async () => {
    const res = await sendOnboardingLink({ doctorId: NEW_DOCTOR, adminId: ADMIN }, { dispatch: noDispatch, testTo: TEST_INBOX });
    expect(res).toMatchObject({ ok: true, to: "test" });
    first = await tokenFromOutbox(owner!);

    const links = await owner!.query(`select token_hash, expires_at, created_at, cancelled_at from web.doctor_onboarding_links where doctor_id = $1`, [NEW_DOCTOR]);
    expect(links.rows).toHaveLength(1);
    expect(links.rows[0].token_hash).toBe(createHash("sha256").update(first).digest("hex"));
    expect(links.rows[0].token_hash).not.toBe(first);
    const days = (Date.parse(links.rows[0].expires_at) - Date.parse(links.rows[0].created_at)) / 86_400_000;
    expect(days).toBe(30);

    const row = await owner!.query(`select status, sent_at from web.doctor_onboarding where doctor_id = $1`, [NEW_DOCTOR]);
    expect(row.rows[0].status).toBe("sent");
    // No health data and no answers: a surname, a link and a date.
    const mail = await owner!.query(`select params from web.email_outbox where template = 'doctor-onboarding' and to_address = $1`, [TEST_INBOX]);
    expect(Object.keys(mail.rows[0].params).sort()).toEqual(["doctorName", "expiresOn", "onboardingUrl"]);
    expect(mail.rows[0].params.doctorName).toBe("Onboarding");
  });

  it("refuses a doctor with no address when EMAIL_TEST_TO is not set, and a live doctor", async () => {
    expect(await sendOnboardingLink({ doctorId: LIVE_DOCTOR, adminId: ADMIN }, { dispatch: noDispatch, testTo: "" })).toEqual({ ok: false, error: "live" });
    await owner!.query(`update web.doctor_profiles set published = false where id = $1`, [LIVE_DOCTOR]);
    expect(await sendOnboardingLink({ doctorId: LIVE_DOCTOR, adminId: ADMIN }, { dispatch: noDispatch, testTo: "" })).toEqual({ ok: false, error: "noEmail" });
    await owner!.query(`update web.doctor_profiles set published = true where id = $1`, [LIVE_DOCTOR]);
  });

  it("7c.2: every section saves as she goes, then submits; answers land on her profile", async () => {
    const opened = await openOnboarding(first);
    expect(opened?.doctor.id).toBe(NEW_DOCTOR);

    expect(
      await saveOnboardingSection(first, "about", {
        name: "Dr Anna Onboarding",
        practiceName: "Paarl Family Practice",
        town: "Paarl",
        hpcsa: "MP 0123456",
        languages: ["English", "Afrikaans"],
        bio: "Twenty years in general practice.",
      }),
    ).toMatchObject({ ok: true, status: "started", done: ["about"] });
    expect(
      await saveOnboardingSection(first, "appointments", {
        bookingMode: "own",
        bookingUrl: "https://book.example.co.za/anna/30",
        bookingUrlQuick: "https://book.example.co.za/anna/15",
        video: "teams_help",
        hours: ["weekday_evenings", "saturdays"],
      }),
    ).toMatchObject({ ok: true });
    expect(await saveOnboardingSection(first, "fees", { feeFirst: "650", feeFollowUp: "450", feeQuick: "300", claimsHelp: "yes" })).toMatchObject({ ok: true });
    expect(await saveOnboardingSection(first, "before", { extras: ["smoking", "blood_pressure"], note: "Her sleep, please." })).toMatchObject({ ok: true });
    expect(await saveOnboardingSection(first, "appointments", { bookingMode: "own", bookingUrl: "http://not-secure.example.com" })).toEqual({
      ok: false,
      error: "issues",
      issues: ["bookingUrl"],
    });

    const alerts = new FakeAlerts();
    const alertDeps = { enabled: true, alerts };
    expect(await submitOnboarding(first, { recording: true, cover: true, training: true }, new Date(), alertDeps)).toEqual({
      ok: false,
      error: "agreements",
    });
    expect(alerts.posted).toEqual([]);
    const submitted = await submitOnboarding(first, { recording: true, cover: true, training: true, notes: true }, new Date(), alertDeps);
    expect(submitted).toMatchObject({ ok: true, status: "submitted", done: ["about", "appointments", "fees", "before", "agreements"] });

    // 7c.7: #pilot-alerts hears once, with her surname only.
    expect(alerts.posted).toEqual(["A doctor has submitted onboarding. Dr Onboarding."]);
    expect(await submitOnboarding(first, { recording: true, cover: true, training: true, notes: true }, new Date(), alertDeps)).toMatchObject({
      ok: true,
    });
    expect(alerts.posted).toHaveLength(1);
    const queued = await owner!.query(`select text, status from web.pilot_alerts where idempotency_key = $1`, [
      `onboarding-submitted:${NEW_DOCTOR}`,
    ]);
    expect(queued.rows).toEqual([{ text: "A doctor has submitted onboarding. Dr Onboarding.", status: "sent" }]);
    expect(queued.rows[0].text).not.toMatch(/Anna|Paarl|MP 0123456|@/);

    const p = await owner!.query(`select * from web.doctor_profiles where id = $1`, [NEW_DOCTOR]);
    expect(p.rows[0]).toMatchObject({
      town: "Paarl",
      bio: "Twenty years in general practice.",
      languages: ["English", "Afrikaans"],
      booking_url: "https://book.example.co.za/anna/30",
      booking_url_quick: "https://book.example.co.za/anna/15",
      uses_teams: true,
      published: false,
    });
    const o = await owner!.query(`select * from web.doctor_onboarding where doctor_id = $1`, [NEW_DOCTOR]);
    expect(o.rows[0]).toMatchObject({
      status: "submitted",
      practice_name: "Paarl Family Practice",
      hpcsa_number: "MP 0123456",
      booking_mode: "own",
      video_platform: "teams_help",
      hours: ["weekday_evenings", "saturdays"],
      fee_first: 650,
      fee_follow_up: 450,
      fee_quick: 300,
      claims_help: true,
      extra_questions: ["smoking", "blood_pressure"],
      note: "Her sleep, please.",
    });
    for (const k of ["agreed_recording_at", "agreed_cover_at", "agreed_training_at", "agreed_notes_at", "submitted_at"]) {
      expect(o.rows[0][k]).not.toBeNull();
    }
  });

  it("the link reads and changes only her own row, never the team's switch", async () => {
    const hash = onboardingTokenHash(first);
    await withOnboardingLink(hash, async (db) => {
      expect((await db.query(`select doctor_id from web.doctor_onboarding where doctor_id <> $1`, [NEW_DOCTOR])).rowCount).toBe(0);
      expect((await db.query(`select id from web.doctor_profiles where not published`)).rows.map((r) => r.id)).toEqual([NEW_DOCTOR]);
      expect((await db.query(`update web.doctor_profiles set bio = 'x' where id = $1`, [LIVE_DOCTOR])).rowCount).toBe(0);
      expect((await db.query(`select * from web.doctor_contacts`)).rowCount).toBe(0);
    });
    await expect(withOnboardingLink(hash, (db) => db.query(`select * from web.doctor_onboarding_links`))).rejects.toThrow(/permission denied/);
    await expect(
      withOnboardingLink(hash, (db) => db.query(`update web.doctor_profiles set published = true where id = $1`, [NEW_DOCTOR])),
    ).rejects.toThrow(/may not change/);
    await expect(
      withOnboardingLink(hash, (db) => db.query(`update web.doctor_onboarding set status = 'not_sent' where doctor_id = $1`, [NEW_DOCTOR])),
    ).rejects.toThrow(/row-level security/);
  });

  it("7c.3: a resent link cancels the old one; expired and wrong tokens open nothing", async () => {
    const res = await sendOnboardingLink({ doctorId: NEW_DOCTOR, adminId: ADMIN }, { dispatch: noDispatch, testTo: TEST_INBOX });
    expect(res.ok).toBe(true);
    second = await tokenFromOutbox(owner!);
    expect(second).not.toBe(first);
    expect(await openOnboarding(first)).toBeNull();
    expect(await saveOnboardingSection(first, "fees", { feeFirst: "1" })).toEqual({ ok: false, error: "gone" });
    expect((await openOnboarding(second))?.onboarding.status).toBe("submitted");

    expect(await openOnboarding("0".repeat(64))).toBeNull();
    expect(await openOnboarding("not-a-token")).toBeNull();

    await owner!.query(`update web.doctor_onboarding_links set created_at = now() - interval '31 days', expires_at = now() - interval '1 day' where token_hash = $1`, [
      onboardingTokenHash(second),
    ]);
    expect(await openOnboarding(second)).toBeNull();
    await owner!.query(`update web.doctor_onboarding_links set created_at = now(), expires_at = now() + interval '30 days' where token_hash = $1`, [
      onboardingTokenHash(second),
    ]);
  });

  it("7c.4: Live is refused before submit and allowed after; the link then stops", async () => {
    await owner!.query(`update web.doctor_onboarding set status = 'started', submitted_at = null where doctor_id = $1`, [NEW_DOCTOR]);
    expect(await saveDoctor(NEW_DOCTOR, FILLED_PROFILE(true))).toEqual({ ok: false, issues: ["live"] });
    expect((await owner!.query(`select published from web.doctor_profiles where id = $1`, [NEW_DOCTOR])).rows[0].published).toBe(false);
    // A new doctor can't be created Live either.
    expect(await saveDoctor(null, { ...FILLED_PROFILE(true), name: "Dr Nobody Yet" })).toEqual({ ok: false, issues: ["live"] });

    await owner!.query(`update web.doctor_onboarding set status = 'submitted', submitted_at = now() where doctor_id = $1`, [NEW_DOCTOR]);
    expect(await saveDoctor(NEW_DOCTOR, FILLED_PROFILE(true))).toEqual({ ok: true });
    expect((await owner!.query(`select published from web.doctor_profiles where id = $1`, [NEW_DOCTOR])).rows[0].published).toBe(true);
    expect(await openOnboarding(second)).toBeNull();
    // A doctor already Live stays Live when the team edits her.
    expect(await saveDoctor(LIVE_DOCTOR, { ...FILLED_PROFILE(true), name: "Dr Lindiwe Livedoctor" })).toEqual({ ok: true });
  });

  describe("7c.5: extra history questions", () => {
    let summaryToken = "";

    beforeAll(async () => {
      // Her doctor chose two extras (the order here is not the list's order).
      await owner!.query(
        `insert into web.doctor_onboarding (doctor_id, status, extra_questions,
           agreed_recording_at, agreed_cover_at, agreed_training_at, agreed_notes_at, submitted_at)
         values ($1, 'submitted', '{smoking,womb_ovaries_removed}', now(), now(), now(), now(), now())`,
        [LIVE_DOCTOR],
      );
      await owner!.query(
        `insert into research.visitors (visitor_id, price_group, source, user_id, paid_reason) values ($1, 'A', 'direct', $2, 'doctor')`,
        [V, U],
      );
      await owner!.query(
        `insert into research.journey_events (visitor_id, from_step, step, price_group, meta, occurred_at) values
           ($1, null, 'joined', 'A', '{}', now() - interval '5 days'),
           ($1, 'joined', 'paywall_seen', 'A', '{}', now() - interval '5 days' + interval '1 minute'),
           ($1, 'paywall_seen', 'paid', 'A', '{}', now() - interval '4 days'),
           ($1, 'paid', 'matched', 'A', jsonb_build_object('doctor_id', $2::text), now() - interval '3 days')`,
        [V, LIVE_DOCTOR],
      );
      await owner!.query(
        `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code, recorded_at)
         values ('C3', 'C3-test', 'x', $1, $2, 'en', now() - interval '4 days')`,
        [U, V],
      );
      await withService((db) => assignPilotNo(db, V));
      summaryToken = await withService((db) => ensureDoctorLink(db, { userId: U, visitorId: V, doctorId: LIVE_DOCTOR }));
      h.user = { id: U, email: "7c-her@example.test", role: "member", mfa: false };
    });

    it("with the flag on, she sees her doctor's extras and her doctor's summary shows her answers", async () => {
      vi.stubEnv("DOCTOR_EXTRA_QUESTIONS_ENABLED", "true");
      const m = await requireMember("/my-journey/doctor/before");
      const screen = await doctorScreen(m, new Date());
      expect(screen?.extraQuestions.map((q) => q.id)).toEqual(["womb_ovaries_removed", "smoking"]);

      const saved = await saveHerIntake(
        m,
        { goingOn: "Hot nights", extra: { smoking: { choice: "no" }, liver_disease: { choice: "yes" }, womb_ovaries_removed: { choice: "yes", detail: "2019" } } },
        new Date(),
      );
      expect(saved).toEqual({ ok: true });
      const stored = await owner!.query(`select answers from care.intake_answers where user_id = $1`, [U]);
      // Only her doctor's questions are kept.
      expect(stored.rows[0].answers.extra).toEqual({ smoking: { choice: "no" }, womb_ovaries_removed: { choice: "yes", detail: "2019" } });

      const summary = await openDoctorSummary(summaryToken);
      expect(summary?.intake?.answers.extra).toEqual({ smoking: { choice: "no" }, womb_ovaries_removed: { choice: "yes", detail: "2019" } });
    });

    it("with the flag off, neither shows", async () => {
      vi.stubEnv("DOCTOR_EXTRA_QUESTIONS_ENABLED", "false");
      const m = await requireMember("/my-journey/doctor/before");
      expect((await doctorScreen(m, new Date()))?.extraQuestions).toEqual([]);
      const summary = await openDoctorSummary(summaryToken);
      expect(summary?.intake?.answers.goingOn).toBe("Hot nights");
      expect(summary?.intake?.answers.extra).toEqual({});
    });

    it("7c.8: 'Your doctor' says her doctor helps with medical aid claims only after a Yes", async () => {
      const m = await requireMember("/my-journey/doctor");
      // Not answered yet.
      expect((await doctorScreen(m, new Date()))?.doctor.claimsHelp).toBe(false);
      await owner!.query(`update web.doctor_onboarding set claims_help = false where doctor_id = $1`, [LIVE_DOCTOR]);
      expect((await doctorScreen(m, new Date()))?.doctor.claimsHelp).toBe(false);
      await owner!.query(`update web.doctor_onboarding set claims_help = true where doctor_id = $1`, [LIVE_DOCTOR]);
      expect((await doctorScreen(m, new Date()))?.doctor.claimsHelp).toBe(true);
    });

    it("withdrawing C3 hides her extra answers from her doctor like the rest", async () => {
      vi.stubEnv("DOCTOR_EXTRA_QUESTIONS_ENABLED", "true");
      await owner!.query(
        `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code, action, recorded_at)
         values ('C3', 'C3-test', 'x', $1, $2, 'en', 'withdrawn', now())`,
        [U, V],
      );
      expect(await openDoctorSummary(summaryToken)).toBeNull();
    });
  });
});
