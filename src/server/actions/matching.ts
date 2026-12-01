"use server";

import { revalidatePath } from "next/cache";
import { GROUP_LABEL, pilotId, pilotNumberFrom } from "@/lib/domain/alerts";
import { EmailParamsError } from "@/lib/domain/email-fields";
import {
  WAITING_WARN_HOURS,
  doctorGaps,
  hoursWaiting,
  languageLabel,
  meetDoctorKey,
  meetDoctorParams,
  paidLabel,
  shortLanguages,
} from "@/lib/domain/matching";
import type { MatchResult, MatchingView } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import { lockVisitorJourney } from "@/server/data/journey-events";
import {
  matchingDoctor,
  matchingDoctors,
  matchingQueue,
  memberEmail,
  queueMemberByPilotNumber,
  visitorIdForPilot,
} from "@/server/data/matching";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { appendJourneyStep } from "@/server/journey-events";

/** "Not asked": Mandi doesn't ask her province. */
const PROVINCE_NOT_ASKED = "Not asked";

/**
 * /admin/matching (TP66): who is waiting and the doctors to choose from.
 * Admin with MFA only. Read through the service role (research schema).
 * Pilot IDs only: nothing that names her or says anything about her health.
 */
export async function fetchMatching(now: Date = new Date()): Promise<MatchingView> {
  await requireAdminAal2();
  const { queue, doctors } = await withService(async (db) => ({
    queue: await matchingQueue(db),
    doctors: await matchingDoctors(db),
  }));
  const items = queue.map((q) => {
    const hours = hoursWaiting(new Date(q.paid_at), now);
    return {
      pilotId: pilotId(q.pilot_number),
      paid: paidLabel(new Date(q.paid_at)),
      hoursWaiting: hours,
      overWarn: hours > WAITING_WARN_HOURS,
      language: languageLabel(q.language_code),
      province: PROVINCE_NOT_ASKED,
      group: GROUP_LABEL[q.price_group],
    };
  });
  return {
    queue: items,
    doctors: doctors.map((d) => ({
      id: d.id,
      name: d.name,
      languages: shortLanguages(d.languages),
      based: d.town,
      active: d.active,
      gaps: doctorGaps(d),
    })),
    waiting: items.length,
    over24h: items.filter((i) => i.overWarn).length,
  };
}

/**
 * Match one woman with a doctor: records `matched` (the doctor in its meta)
 * and queues "Meet your doctor" (TP37) in the same transaction, so the email
 * goes once and only with the match. Her journey lock is taken before she is
 * checked against the queue, so a second click finds her matched and stops.
 */
export async function matchMember(pilot: string, doctorId: string): Promise<MatchResult> {
  const actor = await requireAdminAal2();
  const pilotNumber = pilotNumberFrom(pilot);
  if (pilotNumber === null || typeof doctorId !== "string") return { ok: false, error: "notInQueue" };

  type Outcome = MatchResult | { ok: true; pilotId: string; doctorName: string; emailQueued: boolean; key: string };
  let outcome: Outcome;
  try {
    outcome = await withService(async (db): Promise<Outcome> => {
      const found = await visitorIdForPilot(db, pilotNumber);
      if (!found) return { ok: false, error: "notInQueue" };
      await lockVisitorJourney(db, found.visitor_id);
      const member = await queueMemberByPilotNumber(db, pilotNumber);
      if (!member) return { ok: false, error: "notInQueue" };

      const doctor = await matchingDoctor(db, doctorId);
      if (!doctor) return { ok: false, error: "doctor" };
      if (doctorGaps(doctor).length > 0) return { ok: false, error: "doctorProfile" };

      const to = member.user_id ? await memberEmail(db, member.user_id) : null;
      if (!to) return { ok: false, error: "noEmail" };

      await appendJourneyStep(db, member, "matched", { doctor_id: doctor.id, matched_by: actor.id });
      const key = meetDoctorKey(member.visitor_id);
      const emailQueued = await queueEmail(db, {
        key,
        template: "meet-doctor",
        lang: "en",
        to,
        params: meetDoctorParams(doctor, emailContext().origin),
      });
      return { ok: true, pilotId: pilotId(pilotNumber), doctorName: doctor.name, emailQueued, key };
    });
  } catch (error) {
    // A doctor's intro the email refuses (a health word) rolls the match back.
    if (error instanceof EmailParamsError) return { ok: false, error: "doctorProfile" };
    console.error(`[matching] match failed: ${error instanceof Error ? error.name : "unknown"}`);
    return { ok: false, error: "unavailable" };
  }

  if (!outcome.ok) return outcome;
  const { key, ...result } = outcome as Extract<Outcome, { key: string }>;
  // Send now; if that fails the row stays pending for the sweep.
  if (result.emailQueued) await dispatchEmails({ key }).catch(() => console.error("[matching] email dispatch failed"));
  revalidatePath("/admin/matching");
  return result;
}
