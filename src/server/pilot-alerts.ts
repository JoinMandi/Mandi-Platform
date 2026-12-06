/**
 * #pilot-alerts (TP65, TP67), the application side. Server only; not a
 * Server Action.
 *
 * Alerts go through web.pilot_alerts: queued once per woman by key, then
 * posted to Make (src/server/integrations/make-alerts.ts), which posts them to
 * Slack. They carry a pilot ID, her price group and her language or joining
 * choice only (src/lib/domain/alerts.ts). A failed payment is never an alert
 * here: it goes to Busi by email (src/server/payments.ts).
 *
 * Off unless PILOT_ALERTS_ENABLED is exactly "true": then nothing is queued
 * and nothing is posted, so turning it on later doesn't post a backlog.
 *
 * Nothing here may stop her joining: callers catch and log a short code.
 */
import {
  alertKeys,
  anotherDoctorText,
  needsTimeText,
  onboardingSubmittedText,
  matchNeededText,
  matchOverdueText,
  paymentReceivedText,
  pilotId,
} from "@/lib/domain/alerts";
import { doctorSurname } from "@/lib/domain/doctor-onboarding";
import { matchIsOverdue, matchOverdueMinutes } from "@/lib/domain/matching";
import { visitorConsentLanguage } from "@/server/data/consents";
import { doctorById } from "@/server/data/doctors";
import { lastJourneyEvent } from "@/server/data/journey-events";
import { listMatchQueue } from "@/server/data/matching";
import {
  claimPendingAlerts,
  enqueuePilotAlert,
  markAlertFailed,
  markAlertSent,
} from "@/server/data/pilot-alerts";
import { assignPilotNo, findVisitor } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";
import type { Alerts } from "@/server/integrations/alerts";
import { MakeAlerts } from "@/server/integrations/make-alerts";
import type { ServiceRunner } from "@/server/journey-events";

export interface AlertDeps {
  service?: ServiceRunner;
  alerts?: Alerts;
  /** Defaults to PILOT_ALERTS_ENABLED === "true". */
  enabled?: boolean;
  now?: Date;
  /** Defaults to MATCH_OVERDUE_MINUTES (2880, 48 hours). */
  overdueMinutes?: number;
}

export function pilotAlertsOn(value: string | undefined = process.env.PILOT_ALERTS_ENABLED): boolean {
  return value === "true";
}

function on(deps: AlertDeps): boolean {
  return deps.enabled ?? pilotAlertsOn();
}

/**
 * Posts pending alerts (all, or the one with `key`). Claiming commits before
 * posting, so each alert is posted at most once; a failed post goes back to
 * pending until its fifth try.
 */
export async function dispatchPilotAlerts(
  opts: { key?: string; limit?: number } = {},
  deps: AlertDeps = {},
): Promise<{ alertsSent: number; alertsFailed: number }> {
  if (!on(deps)) return { alertsSent: 0, alertsFailed: 0 };
  const service = deps.service ?? withService;
  const alerts = deps.alerts ?? new MakeAlerts();
  const claimed = await service((db) => claimPendingAlerts(db, opts.limit ?? 20, opts.key));
  let alertsSent = 0;
  let alertsFailed = 0;
  for (const alert of claimed) {
    const result = await alerts.post({ text: alert.text });
    if (result.ok) {
      await service((db) => markAlertSent(db, alert.id));
      alertsSent++;
    } else {
      await service((db) => markAlertFailed(db, alert.id, alert.attempts, result.code));
      console.error(`[pilot-alerts] post failed: ${result.code}`);
      alertsFailed++;
    }
  }
  return { alertsSent, alertsFailed };
}

/**
 * After a joining step (what matters most, or C3): queues the alert her
 * choices now call for, and posts it.
 *
 * - "See a doctor" and C3 given: "New member to match with a doctor."
 * - Daily diary or Menopause 101: "Payment received."
 *
 * Only while her journey is at `paid`. Returns the key queued, or null.
 */
export async function alertAfterJoiningStep(visitorId: string, deps: AlertDeps = {}): Promise<string | null> {
  if (!on(deps)) return null;
  const service = deps.service ?? withService;
  const key = await service(async (db) => {
    const visitor = await findVisitor(db, visitorId);
    if (!visitor?.paid_reason) return null;
    const last = await lastJourneyEvent(db, visitorId);
    if (last?.step !== "paid") return null;

    if (visitor.paid_reason === "doctor") {
      const c3 = await visitorConsentLanguage(db, visitorId, "C3");
      if (!c3.granted) return null;
      const no = await assignPilotNo(db, visitorId);
      if (!no) return null;
      const k = alertKeys.matchNeeded(visitorId);
      return (await enqueuePilotAlert(db, k, matchNeededText(pilotId(no), visitor.price_group, c3.language))) ? k : null;
    }

    const no = await assignPilotNo(db, visitorId);
    if (!no) return null;
    const k = alertKeys.paymentReceived(visitorId);
    return (await enqueuePilotAlert(db, k, paymentReceivedText(pilotId(no), visitor.price_group, visitor.paid_reason)))
      ? k
      : null;
  });
  if (key) await dispatchPilotAlerts({ key }, deps);
  return key;
}

/**
 * The cron side: "Match overdue (48 h)" for each woman still in the matching
 * queue 48 hours after paying (MATCH_OVERDUE_MINUTES; staging may shorten it). Once per woman (the key). Returns how many
 * were queued.
 */
export async function queueOverdueAlerts(deps: AlertDeps = {}): Promise<{ overdueQueued: number }> {
  if (!on(deps)) return { overdueQueued: 0 };
  const service = deps.service ?? withService;
  const now = deps.now ?? new Date();
  const minutes = deps.overdueMinutes ?? matchOverdueMinutes(process.env.MATCH_OVERDUE_MINUTES);
  return service(async (db) => {
    let overdueQueued = 0;
    for (const row of await listMatchQueue(db)) {
      if (!matchIsOverdue(new Date(row.paid_at), now, minutes)) continue;
      const no = row.pilot_no ?? (await assignPilotNo(db, row.visitor_id));
      if (!no) continue;
      if (await enqueuePilotAlert(db, alertKeys.matchOverdue(row.visitor_id), matchOverdueText(pilotId(no)))) {
        overdueQueued++;
      }
    }
    return { overdueQueued };
  });
}

/**
 * Stage 7a: queues and posts one of her doctor alerts (pilot ID only). Never
 * throws: a failed alert must not stop her booking. Returns the key queued,
 * or null when alerts are off, she has no pilot number or it was already queued.
 */
export async function alertForDoctorStep(
  visitorId: string,
  kind: "needsTime" | "anotherDoctor",
  scope: string,
  deps: AlertDeps = {},
): Promise<string | null> {
  if (!on(deps)) return null;
  const service = deps.service ?? withService;
  try {
    const key = await service(async (db) => {
      const no = await assignPilotNo(db, visitorId);
      if (!no) return null;
      const k = kind === "needsTime" ? alertKeys.needsTime(visitorId, scope) : alertKeys.anotherDoctor(visitorId, scope);
      const text = kind === "needsTime" ? needsTimeText(pilotId(no)) : anotherDoctorText(pilotId(no));
      return (await enqueuePilotAlert(db, k, text)) ? k : null;
    });
    if (key) await dispatchPilotAlerts({ key }, deps);
    return key;
  } catch (error) {
    console.error(`[pilot-alerts] ${kind} alert failed: ${error instanceof Error ? error.name : "error"}`);
    return null;
  }
}

/**
 * Stage 7c: "A doctor has submitted onboarding. Dr [Surname]." Her surname
 * only, once per doctor (the key), so saving again after submitting doesn't
 * post again. Never throws: a failed alert must not stop her submitting.
 * Returns the key queued, or null.
 */
export async function alertOnboardingSubmitted(doctorId: string, deps: AlertDeps = {}): Promise<string | null> {
  if (!on(deps)) return null;
  const service = deps.service ?? withService;
  try {
    const key = await service(async (db) => {
      const doctor = await doctorById(db, doctorId);
      if (!doctor) return null;
      const k = alertKeys.onboardingSubmitted(doctorId);
      return (await enqueuePilotAlert(db, k, onboardingSubmittedText(doctorSurname(doctor.name)))) ? k : null;
    });
    if (key) await dispatchPilotAlerts({ key }, deps);
    return key;
  } catch (error) {
    console.error(`[pilot-alerts] onboarding alert failed: ${error instanceof Error ? error.name : "error"}`);
    return null;
  }
}
