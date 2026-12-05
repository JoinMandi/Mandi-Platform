/**
 * Matching (TP66), the application side. Server only; not a Server Action.
 * Callers check the admin first (src/server/actions/matching.ts).
 *
 * - `matchingScreen` builds the queue and the doctor list for /admin/matching:
 *   pilot IDs, times, languages and price groups only.
 * - `matchMember` records her `matched` step and queues "Meet your doctor"
 *   (TP37), signed by the admin, in one transaction, once.
 */
import { groupLabel, languageLabel, pilotId, pilotNoFrom } from "@/lib/domain/alerts";
import {
  meetDoctorParams,
  missingForEmail,
  paidLabel,
  shortLanguages,
  waitingHours,
} from "@/lib/domain/matching";
import { memberLanguage, sastTime, shortDate } from "@/lib/domain/member-dates";
import type { MatchingScreen, MatchResult } from "@/lib/types/models";
import { lastJourneyEvent, lockVisitorJourney } from "@/server/data/journey-events";
import { listDoctorContacts } from "@/server/data/doctors";
import {
  findMatchCandidate,
  findMatchingDoctor,
  listMatched,
  listMatchingDoctors,
  listMatchQueue,
} from "@/server/data/matching";
import { assignPilotNo } from "@/server/data/visitors";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { recordJourneyStep, type ServiceRunner } from "@/server/journey-events";

export interface MatchingDeps {
  service?: ServiceRunner;
  now?: Date;
  /** Sends TP37 straight away; the sweep would otherwise send it within 15 minutes. */
  dispatch?: (opts: { key: string }) => Promise<unknown>;
}

const KIND_LABEL: Record<string, string> = { first: "first", follow_up: "follow-up", quick: "15 min" };

/** "7 Jan 18:00", SAST. */
function appointmentLabel(iso: string): string {
  return `${shortDate(iso, "en")} ${sastTime(iso)}`;
}

export async function matchingScreen(deps: MatchingDeps = {}): Promise<MatchingScreen> {
  const service = deps.service ?? withService;
  const now = deps.now ?? new Date();
  return service(async (db) => {
    const rows = await listMatchQueue(db);
    const queue = [];
    for (const row of rows) {
      const no = row.pilot_no ?? (await assignPilotNo(db, row.visitor_id));
      if (!no) continue;
      const paidAt = new Date(row.paid_at);
      queue.push({
        pilotId: pilotId(no),
        paid: paidLabel(paidAt),
        waitingHours: waitingHours(paidAt, now),
        language: languageLabel(row.lang),
        // We don't ask her province yet: the screen says "Not asked".
        province: null,
        group: groupLabel(row.price_group),
      });
    }
    const doctors = (await listMatchingDoctors(db)).map((d) => ({
      id: d.id,
      name: d.name,
      languages: shortLanguages(d.languages),
      speaksEnglish: (d.languages ?? []).includes("English"),
      speaksAfrikaans: (d.languages ?? []).includes("Afrikaans"),
      town: d.town,
      active: d.active,
      missing: missingForEmail(d),
    }));
    const contacts = new Set((await listDoctorContacts(db)).filter((c) => c.appointment_email).map((c) => c.doctor_id));
    const matched = [];
    for (const row of await listMatched(db)) {
      if (!row.pilot_no || !row.user_id) continue;
      matched.push({
        pilotId: pilotId(row.pilot_no),
        doctorName: row.doctor_name,
        step: row.step,
        next: row.next_at ? `${appointmentLabel(row.next_at)} · ${KIND_LABEL[row.next_kind ?? ""] ?? row.next_kind}` : null,
        doctorEmail: contacts.has(row.doctor_id),
      });
    }
    return { queue, doctors, matched };
  });
}

/** Meet your doctor is keyed per woman: queued once, whoever clicks twice. */
export function meetDoctorKey(visitorId: string): string {
  return `meet-doctor:${visitorId}`;
}

type Outcome = MatchResult | { ok: true; pilotId: string; doctorName: string; key: string };

async function matchInTransaction(
  db: Db,
  input: { pilotNo: number; doctorId: string; adminId: string },
): Promise<Outcome> {
  const her = await findMatchCandidate(db, input.pilotNo);
  if (!her) return { ok: false, error: "notFound" };

  await lockVisitorJourney(db, her.visitor_id);
  const last = await lastJourneyEvent(db, her.visitor_id);
  // Only from `paid`: a second click, or a woman already matched, changes nothing.
  if (last?.step !== "paid" || her.paid_reason !== "doctor" || !her.c3_granted) {
    return { ok: false, error: "notWaiting" };
  }
  const doctor = await findMatchingDoctor(db, input.doctorId);
  if (!doctor) return { ok: false, error: "doctor" };
  if (missingForEmail(doctor).length > 0) return { ok: false, error: "doctorIncomplete" };
  if (!her.email) return { ok: false, error: "noEmail" };

  const params = meetDoctorParams(doctor, `${emailContext().origin}/my-journey/doctor`);
  // The same transaction: recordJourneyStep runs on this client, under the lock already held.
  await recordJourneyStep(her, "matched", { doctor_id: doctor.id, matched_by: input.adminId }, (fn) => fn(db));
  const key = meetDoctorKey(her.visitor_id);
  // In her language (Me, Stage 8a); the template falls back to English until it has an Afrikaans text.
  await queueEmail(db, { key, template: "meet-doctor", lang: memberLanguage(her.language_code), to: her.email, params });
  return { ok: true, pilotId: pilotId(input.pilotNo), doctorName: doctor.name, key };
}

/**
 * Matches the woman with this pilot ID to a doctor: records `matched` (from
 * `paid` only) and queues TP37, together or not at all.
 */
export async function matchMember(
  input: { pilotId: string; doctorId: string; admin: { id: string; email: string | null } },
  deps: MatchingDeps = {},
): Promise<MatchResult> {
  const pilotNo = pilotNoFrom(input.pilotId);
  if (!pilotNo) return { ok: false, error: "notFound" };
  if (!/^[0-9a-f-]{36}$/i.test(input.doctorId)) return { ok: false, error: "doctor" };

  const service = deps.service ?? withService;
  let outcome: Outcome;
  try {
    outcome = await service((db) =>
      matchInTransaction(db, { pilotNo, doctorId: input.doctorId, adminId: input.admin.id }),
    );
  } catch (error) {
    console.error(`[matching] match failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
  if (!outcome.ok) return outcome;
  if ("key" in outcome) {
    const dispatch = deps.dispatch ?? ((opts: { key: string }) => dispatchEmails(opts));
    await dispatch({ key: outcome.key }).catch(() => console.error("[matching] TP37 dispatch deferred"));
  }
  return { ok: true, pilotId: outcome.pilotId, doctorName: outcome.doctorName };
}
