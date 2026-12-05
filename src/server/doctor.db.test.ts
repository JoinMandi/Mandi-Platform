import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Stage 7a against the real local database (`npm run test:db`): recording an
 * appointment (7a.4), the doctor's outcome and her follow-up (7a.5) and the
 * 48-hour "Before your consultation" reminder (7a.6). Only her session,
 * Next's redirect/revalidate and the email sender are faked.
 *
 * Synthetic women only. Every row is keyed by the ids below and removed after.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string; role: "member"; mfa: boolean } }));

vi.mock("@/server/auth", () => ({ getSessionUser: async () => h.user }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: async () => ({ claimed: 0, sent: 0, retry: 0, failed: 0 }),
}));

import { pilotId } from "@/lib/domain/alerts";
import { addDays, sastDay } from "@/lib/domain/member-dates";
import { queueIntakeReminders, recordAppointment } from "@/server/appointments";
import { assignPilotNo } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";
import { sendOutcome } from "@/server/doctor-side";
import { doctorLinkToken } from "@/server/doctor-links";
import { doctorScreen } from "@/server/her-doctor";
import { memberStage, requireMember } from "@/server/member";

const id = (n: number) => `7b7b7b7b-0000-4000-8000-${String(n).padStart(12, "0")}`;
const V = id(1);
const U = id(11);
const ADMIN = id(12);
const DOCTOR = id(901);
/** In staging the doctor's appointment email is set to the test inbox. */
const DOCTOR_EMAIL = process.env.EMAIL_TEST_TO?.trim() || "doctor-7a@example.test";
const noDispatch = async () => undefined;

async function cleanUp(owner: Client) {
  await owner.query(
    `delete from web.email_outbox where idempotency_key in (
       select 'new-appointment:' || id from care.appointments where user_id = $1
       union select 'intake-reminder:' || id from care.appointments where user_id = $1)`,
    [U],
  );
  await owner.query(`delete from care.treatment_plan_rows where user_id = $1`, [U]);
  await owner.query(`delete from care.appointment_outcomes where appointment_id in (select id from care.appointments where user_id = $1)`, [U]);
  await owner.query(`delete from care.appointments where user_id = $1`, [U]);
  await owner.query(`delete from care.intake_answers where user_id = $1`, [U]);
  await owner.query(`delete from care.doctor_links where user_id = $1`, [U]);
  await owner.query("begin");
  await owner.query("set local session_replication_role = replica");
  await owner.query(`delete from care.consent_records where visitor_id = $1 or user_id = $2`, [V, U]);
  await owner.query("commit");
  await owner.query(`delete from research.journey_events where visitor_id = $1`, [V]);
  await owner.query(`delete from research.visitors where visitor_id = $1`, [V]);
  await owner.query(`delete from web.doctor_contacts where doctor_id = $1`, [DOCTOR]);
  await owner.query(`delete from web.doctor_profiles where id = $1`, [DOCTOR]);
  await owner.query(`delete from web.users where id = any($1)`, [[U, ADMIN]]);
}

describe.skipIf(!ownerUrl)("Stage 7a appointments, outcome and reminder", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;
  let pilot = "";
  // Her first appointment: three days from now at 18:00 SAST.
  const day = addDays(sastDay(new Date()), 3);
  const startsAt = new Date(`${day}T18:00:00+02:00`);
  let appointmentId = "";

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("SESSION_SECRET", process.env.SESSION_SECRET || "7a-test-secret-7a-test-secret-7a-test-secret");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);

    await owner.query(`insert into web.users (id, email, role, language_code) values ($1, '7b-her@example.test', 'member', 'en'), ($2, '7b-admin@example.test', 'admin', 'en')`, [U, ADMIN]);
    await owner.query(
      `insert into web.doctor_profiles (id, name, town, published, booking_url, uses_teams)
       values ($1, 'Dr Naledi Testdoctor', 'Stellenbosch', true, 'https://calendly.com/mandi-test/first', true)`,
      [DOCTOR],
    );
    await owner.query(`insert into web.doctor_contacts (doctor_id, appointment_email) values ($1, $2)`, [DOCTOR, DOCTOR_EMAIL]);
    await owner.query(
      `insert into research.visitors (visitor_id, price_group, source, user_id, paid_reason) values ($1, 'A', 'direct', $2, 'doctor')`,
      [V, U],
    );
    await owner.query(
      `insert into research.journey_events (visitor_id, from_step, step, price_group, meta, occurred_at) values
         ($1, null, 'joined', 'A', '{}', now() - interval '5 days'),
         ($1, 'joined', 'paywall_seen', 'A', '{}', now() - interval '5 days' + interval '1 minute'),
         ($1, 'paywall_seen', 'paid', 'A', '{}', now() - interval '4 days'),
         ($1, 'paid', 'matched', 'A', jsonb_build_object('doctor_id', $2::text), now() - interval '3 days')`,
      [V, DOCTOR],
    );
    await owner.query(
      `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code, recorded_at)
       values ('C3', 'C3-test', 'x', $1, $2, 'en', now() - interval '4 days'),
              ('C4', 'C4-test', 'x', $1, $2, 'en', now() - interval '2 days')`,
      [U, V],
    );
    const no = await withService((db) => assignPilotNo(db, V));
    pilot = pilotId(no!);
    h.user = { id: U, email: "7b-her@example.test", role: "member", mfa: false };
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
  });

  it("7a.4: recording an appointment emails her doctor and shows her card", async () => {
    const result = await recordAppointment(
      { pilotId: pilot, kind: "first", day, time: "18:00", adminId: ADMIN },
      { dispatch: noDispatch },
    );
    expect(result).toMatchObject({ ok: true, pilotId: pilot, emailQueued: true });

    const appt = await owner!.query(`select id, kind, source, status, starts_at from care.appointments where user_id = $1`, [U]);
    expect(appt.rows).toHaveLength(1);
    expect(appt.rows[0]).toMatchObject({ kind: "first", source: "manual", status: "booked" });
    expect(new Date(appt.rows[0].starts_at).toISOString()).toBe(startsAt.toISOString());
    appointmentId = appt.rows[0].id;

    const mail = await owner!.query(`select template, to_address, params from web.email_outbox where idempotency_key = $1`, [
      `new-appointment:${appointmentId}`,
    ]);
    expect(mail.rows).toHaveLength(1);
    expect(mail.rows[0].template).toBe("new-appointment");
    expect(mail.rows[0].to_address).toBe(DOCTOR_EMAIL);
    // Pilot ID, her real C4 answer, no health data.
    expect(mail.rows[0].params).toMatchObject({ pilotId: pilot, recording: "yes", intakeReceived: "no", appointmentTime: "18:00" });
    expect(mail.rows[0].params.summaryUrl).toMatch(/^https:\/\/staging\.joinmandi\.co\.za\/d\/[0-9a-f]{64}$/);

    const step = await owner!.query(`select step from research.journey_events where visitor_id = $1 order by occurred_at desc limit 1`, [V]);
    expect(step.rows[0].step).toBe("booked");

    const m = await requireMember("/my-journey");
    const card = await memberStage(m, new Date());
    expect(card).toMatchObject({ kind: "appointment", intakeDone: false });
  });

  it("7a.6: the 48-hour reminder sends once, and not once she has answered", async () => {
    const at = new Date(startsAt.getTime() - 47 * 3_600_000);
    expect(await queueIntakeReminders({ now: at })).toEqual({ intakeReminders: 1 });
    expect(await queueIntakeReminders({ now: at })).toEqual({ intakeReminders: 0 });
    const key = `intake-reminder:${appointmentId}`;
    const mail = await owner!.query(`select template, params from web.email_outbox where idempotency_key = $1`, [key]);
    expect(mail.rows).toHaveLength(1);
    expect(Object.keys(mail.rows[0].params).sort()).toEqual(["appointmentDate", "appointmentTime", "beforeUrl", "doctorName"]);

    // Too early: three days out sends nothing.
    await owner!.query(`delete from web.email_outbox where idempotency_key = $1`, [key]);
    expect(await queueIntakeReminders({ now: new Date(startsAt.getTime() - 72 * 3_600_000) })).toEqual({ intakeReminders: 0 });

    // Answered: nothing.
    await owner!.query(`insert into care.intake_answers (user_id, answers) values ($1, '{"goingOn":"x"}')`, [U]);
    expect(await queueIntakeReminders({ now: at })).toEqual({ intakeReminders: 0 });
    const none = await owner!.query(`select 1 from web.email_outbox where idempotency_key = $1`, [key]);
    expect(none.rows).toHaveLength(0);
  });

  it("7a.5: an outcome without a follow-up can't be sent; with one, her follow-up card shows", async () => {
    const link = await owner!.query(`select id from care.doctor_links where user_id = $1 and doctor_id = $2`, [U, DOCTOR]);
    const token = doctorLinkToken(link.rows[0].id);
    const after = new Date(startsAt.getTime() + 45 * 60_000);
    const followDay = addDays(day, 42);

    expect(await sendOutcome(token, { attended: "yes" }, { now: after })).toEqual({ ok: false, error: "followUp" });
    expect(await sendOutcome(token, { attended: "yes", followUpDay: followDay }, { now: after })).toEqual({ ok: false, error: "followUp" });
    const before = await owner!.query(`select count(*)::int as n from care.appointments where user_id = $1`, [U]);
    expect(before.rows[0].n).toBe(1);

    const sent = await sendOutcome(
      token,
      {
        attended: "yes",
        readSummary: "before",
        changed: ["treatment_started"],
        treatments: [{ treatment: "Test gel", frequency: "daily", startsOn: day }],
        followUpDay: followDay,
        followUpTime: "18:00",
        feeRand: "650",
        usefulness: 5,
      },
      { now: after },
    );
    expect(sent).toMatchObject({ ok: true });

    const rows = await owner!.query(`select kind, source, status from care.appointments where user_id = $1 order by starts_at`, [U]);
    expect(rows.rows).toEqual([
      { kind: "first", source: "manual", status: "attended" },
      { kind: "follow_up", source: "outcome", status: "booked" },
    ]);
    const step = await owner!.query(`select step from research.journey_events where visitor_id = $1 order by occurred_at desc limit 1`, [V]);
    expect(step.rows[0].step).toBe("attended");

    // A second outcome for the same appointment is refused.
    expect(
      await sendOutcome(token, { attended: "yes", followUpDay: followDay, followUpTime: "18:00" }, { now: after }),
    ).toEqual({ ok: false, error: "noAppointment" });

    const m = await requireMember("/my-journey");
    const screen = await doctorScreen(m, after);
    expect(screen?.followUp).toMatchObject({ kind: "follow_up", source: "outcome" });
    expect(await memberStage(m, after)).toMatchObject({ kind: "followUp" });
  });
});
