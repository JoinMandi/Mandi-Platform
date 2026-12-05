/**
 * The member area (Stage 8a), the application side: who she is, her
 * language, and what each screen shows. Server only; not a Server Action.
 * Pages call these; mutations go through src/server/actions/member.ts.
 *
 * Members only: a signed-in woman whose payment is recorded. Anyone else is
 * sent to sign in, or back to joining.
 *
 * Never her full name: the area greets by time of day and shows her email
 * on Me only.
 */
import { redirect } from "next/navigation";
import { LESSONS, lessonProgress } from "@/lib/domain/lessons";
import { blanketHistory, type MemberRun } from "@/lib/domain/member-blankets";
import { diaryItems, diaryStreak } from "@/lib/domain/member-diary";
import { addDays, memberLanguage, sastDay, type MemberLanguage } from "@/lib/domain/member-dates";
import {
  cardDoctor,
  checkinChannels,
  doctorShortName,
  informationOfficerAddress,
  membershipPrice,
  myDoctorRow,
  privacyRows,
  stageCard,
  type ConsentEvent,
  type StageCard,
} from "@/lib/domain/member";
import { hasPaid } from "@/lib/domain/payment";
import { sanitiseAnswers } from "@/lib/domain/results";
import { extraSecurityChoice, isStaffRole, type ExtraSecurity } from "@/lib/domain/signin";
import type { JourneyStep } from "@/lib/domain/journey";
import type { VisitorRow } from "@/lib/types/database";
import { getSessionUser, type SessionUser } from "@/server/auth";
import { appCodeOn, cognitoErrorName } from "@/server/auth/cognito-native";
import { appointmentsForUser } from "@/server/data/appointments";
import { consentEventsForMember } from "@/server/data/consents";
import { diaryDay, diaryDaysSince } from "@/server/data/diary";
import { lastJourneyEvent } from "@/server/data/journey-events";
import { intakeFor } from "@/server/data/intake";
import { doneLessons } from "@/server/data/lessons";
import { matchedDoctorFor } from "@/server/data/matching";
import { subscriptionForVisitor } from "@/server/data/member-subscriptions";
import { recentResponsesForUser } from "@/server/data/questionnaire";
import { submittedRunsForUser } from "@/server/data/questionnaire-runs";
import { getUserLanguage } from "@/server/data/users";
import { findVisitorByUser } from "@/server/data/visitors";
import { withService, withUser } from "@/server/db/withUser";
import { getPaymentProvider } from "@/server/integrations/payments";
import { hermiWhatsApp } from "@/server/whatsapp";

export interface Member {
  user: SessionUser;
  lang: MemberLanguage;
  visitor: VisitorRow | null;
  step: JourneyStep | null;
}

const asUser = (m: Member) => ({ id: m.user.id, role: m.user.role });

/** Her language, her research visitor and her last journey step. */
async function memberFor(user: SessionUser): Promise<Member> {
  const [lang, found] = await Promise.all([
    withUser({ id: user.id, role: user.role }, (db) => getUserLanguage(db, user.id)),
    withService(async (db) => {
      const visitor = await findVisitorByUser(db, user.id);
      const last = visitor ? await lastJourneyEvent(db, visitor.visitor_id) : null;
      return { visitor, step: (last?.step ?? null) as JourneyStep | null };
    }),
  ]);
  return { user, lang: memberLanguage(lang), visitor: found.visitor, step: found.step };
}

/**
 * The signed-in member, or a redirect: to sign in (back to `path`), or to
 * joining when her payment isn't recorded.
 */
export async function requireMember(path: string): Promise<Member> {
  const user = await getSessionUser();
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(path)}`);
  const m = await memberFor(user);
  if (!hasPaid(m.step)) redirect("/join");
  return m;
}

/**
 * The signed-in member, or null for anyone else (not signed in, or her
 * payment isn't recorded). For pages open to everyone that show the member
 * shell to a member, such as Help.
 */
export async function findMember(): Promise<Member | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const m = await memberFor(user);
  return hasPaid(m.step) ? m : null;
}

// ── Her blankets ──────────────────────────────────────────────────

/** "q29" or "29" → "29": the questionnaire's keys, for sanitiseAnswers. */
function byQuestionId(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) out[k.replace(/^q/, "")] = v;
  return out;
}

/**
 * Her runs, from her submitted questionnaire runs (her visitor's runs,
 * including any redo before joining, were claimed to her account when she
 * joined). When none came through, the runs she brought from her device.
 */
export async function memberRuns(m: Member): Promise<MemberRun[]> {
  return withUser(asUser(m), async (db) => {
    const runs: MemberRun[] = [];
    for (const r of await submittedRunsForUser(db, m.user.id)) {
      const answers = sanitiseAnswers(byQuestionId(r.answers));
      if (answers) runs.push({ id: r.id, answers, at: r.submitted_at });
    }
    if (runs.length > 0) return runs;
    for (const r of await recentResponsesForUser(db, m.user.id, 20)) {
      const answers = sanitiseAnswers(r.answers);
      if (answers && r.completed_at) runs.push({ id: r.id, answers, at: r.completed_at });
    }
    return runs;
  });
}

// ── Home ──────────────────────────────────────────────────────────

export async function memberStage(m: Member, now: Date = new Date()): Promise<StageCard | null> {
  const doctor = m.visitor ? await withService((db) => matchedDoctorFor(db, m.visitor!.visitor_id)) : null;
  // Stage 7a: her appointments with that doctor, and whether she sent "Before your consultation".
  const mine = doctor
    ? await withUser(asUser(m), async (db) => ({
        appointments: (await appointmentsForUser(db, m.user.id, doctor.id)).map((a) => ({
          id: a.id,
          kind: a.kind,
          startsAt: a.starts_at,
          status: a.status,
        })),
        intakeSent: (await intakeFor(db, m.user.id)) !== null,
      }))
    : { appointments: [], intakeSent: false };
  return stageCard({
    paidReason: m.visitor?.paid_reason ?? null,
    step: m.step,
    doctor: doctor ? { name: doctorShortName(doctor.name), town: doctor.town } : null,
    appointments: mine.appointments,
    intakeSent: mine.intakeSent,
    now,
  });
}

export async function diaryStreakFor(m: Member, now: Date): Promise<number> {
  const today = sastDay(now);
  const days = await withUser(asUser(m), (db) => diaryDaysSince(db, m.user.id, addDays(today, -400)));
  return diaryStreak(days, today);
}

export async function lessonsFor(m: Member) {
  const done = await withUser(asUser(m), (db) => doneLessons(db, m.user.id));
  return lessonProgress(done, LESSONS);
}

export async function homeScreen(m: Member, now: Date) {
  const [card, runs, streak, lessons] = await Promise.all([memberStage(m, now), memberRuns(m), diaryStreakFor(m, now), lessonsFor(m)]);
  const history = runs.length > 0 ? blanketHistory(runs) : [];
  return { card, latest: history[history.length - 1] ?? null, streak, lessons, whatsApp: hermiWhatsApp() };
}

// ── Diary ─────────────────────────────────────────────────────────

/** Today's items (mood, energy, sleep and her six) and anything she already saved today. */
export async function diaryScreen(m: Member, now: Date) {
  const today = sastDay(now);
  const runs = await memberRuns(m);
  const history = runs.length > 0 ? blanketHistory(runs) : [];
  const latest = history[history.length - 1] ?? null;
  const items = diaryItems(latest?.answers ?? null);
  const saved = await withUser(asUser(m), (db) => diaryDay(db, m.user.id, today));
  return { today, items, saved: Object.fromEntries(saved.map((e) => [e.item, e.value])) as Record<string, number> };
}

// ── Me and My privacy ─────────────────────────────────────────────

export async function consentEvents(m: Member): Promise<ConsentEvent[]> {
  const rows = await withService((db) => consentEventsForMember(db, m.user.id, m.visitor?.visitor_id ?? null));
  return rows.map((r) => ({ code: r.consent_code, action: r.action, at: r.recorded_at, channels: r.channels }));
}

export async function privacyScreen(m: Member) {
  const [events, card] = await Promise.all([consentEvents(m), memberStage(m)]);
  const rows = privacyRows(events, { doctorPath: m.visitor?.paid_reason === "doctor" });
  return { rows, doctor: cardDoctor(card)?.name ?? null, checkins: checkinChannels(events) };
}

/**
 * Her next payment date, from Paystack: asked live, falling back to the date
 * the subscription webhook carried. Null when neither is known.
 */
async function nextPaymentFor(m: Member): Promise<string | null> {
  if (!m.visitor) return null;
  const sub = await withService((db) => subscriptionForVisitor(db, m.visitor!.visitor_id));
  if (!sub?.subscription_code) return null;
  try {
    return await getPaymentProvider(sub.provider).nextPayment(sub.subscription_code);
  } catch {
    console.error("[member] next payment lookup failed");
    return sub.next_payment_at;
  }
}

/**
 * The Extra security row: whether Cognito asks her for a code, from her
 * account itself. Null when Cognito could not be asked: the row is left out
 * rather than offering the wrong button.
 */
async function extraSecurityFor(m: Member): Promise<ExtraSecurity | null> {
  try {
    return extraSecurityChoice({ appOn: await appCodeOn(m.user.id), staff: isStaffRole(m.user.role) });
  } catch (error) {
    console.warn(`[member] app setting lookup failed: ${cognitoErrorName(error)}`);
    return null;
  }
}

export async function meScreen(m: Member) {
  const [card, events, nextPayment, security] = await Promise.all([
    memberStage(m),
    consentEvents(m),
    nextPaymentFor(m),
    extraSecurityFor(m),
  ]);
  const privacyCount = privacyRows(events, { doctorPath: m.visitor?.paid_reason === "doctor" }).filter(
    (r) => r.action !== "required",
  ).length;
  return {
    email: m.user.email,
    price: membershipPrice(m.visitor?.price_group ?? null),
    nextPayment,
    doctor: myDoctorRow(card),
    whatsApp: hermiWhatsApp(),
    privacyCount,
    security,
  };
}

// ── Ask for your data ─────────────────────────────────────────────

export function informationOfficer(): string | null {
  return informationOfficerAddress(process.env.INFORMATION_OFFICER_EMAIL);
}
