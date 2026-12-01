/**
 * #pilot-alerts, through the alert outbox (Stage 6b: TP65, TP67). Server only;
 * not a Server Action.
 *
 * - The `queue*` functions run inside the caller's service transaction and
 *   write one row per woman per alert. The text comes from
 *   src/lib/domain/alerts.ts (pilot ID, group, language or what she chose),
 *   and web.alert_outbox refuses any other text.
 * - `dispatchAlerts` posts pending rows through the alerts port (Make) once
 *   each. It runs right after queueing and on every sweep. It posts only when
 *   PILOT_ALERTS_ENABLED is exactly "true"; until then rows wait.
 *
 * A failed payment is not an alert: it goes to Busi by email (payments.ts).
 * Texts are never logged; failures carry a short code.
 */
import {
  alertKey,
  matchNeededText,
  matchOverdueText,
  paymentReceivedText,
  pilotId,
  type AlertLanguage,
  type OtherPath,
} from "@/lib/domain/alerts";
import type { PriceGroup } from "@/lib/domain/price-group";
import { claimPendingAlerts, enqueueAlert, markAlertFailed, markAlertSent } from "@/server/data/alert-outbox";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import type { Alerts } from "@/server/integrations/alerts";
import { MakeAlerts } from "@/server/integrations/make-alerts";

export function pilotAlertsOn(value: string | undefined = process.env.PILOT_ALERTS_ENABLED): boolean {
  return value === "true";
}

interface Member {
  visitor_id: string;
  pilot_number: number;
  price_group: PriceGroup;
}

/** She paid, chose "See a doctor" and gave C3. Returns the outbox key, or null if queued before. */
export async function queueMatchNeeded(db: Db, member: Member, language: AlertLanguage): Promise<string | null> {
  const key = alertKey("match-needed", member.visitor_id);
  const text = matchNeededText(pilotId(member.pilot_number), member.price_group, language);
  return (await enqueueAlert(db, { idempotency_key: key, kind: "match-needed", text })) ? key : null;
}

/** She paid and chose the daily diary or Menopause 101. */
export async function queuePaymentReceived(db: Db, member: Member, path: OtherPath): Promise<string | null> {
  const key = alertKey("payment-received", member.visitor_id);
  const text = paymentReceivedText(pilotId(member.pilot_number), member.price_group, path);
  return (await enqueueAlert(db, { idempotency_key: key, kind: "payment-received", text })) ? key : null;
}

/** Not matched 48 hours after paying. Once per woman. */
export async function queueMatchOverdue(db: Db, member: Pick<Member, "visitor_id" | "pilot_number">): Promise<string | null> {
  const key = alertKey("match-overdue", member.visitor_id);
  const text = matchOverdueText(pilotId(member.pilot_number));
  return (await enqueueAlert(db, { idempotency_key: key, kind: "match-overdue", text })) ? key : null;
}

export interface AlertDispatch {
  alertsPosted: number;
  alertsRetry: number;
  alertsFailed: number;
  alertsOff?: true;
}

export interface AlertDeps {
  alerts?: Alerts;
  service?: <T>(fn: (db: Db) => Promise<T>) => Promise<T>;
  enabled?: boolean;
}

const BATCH = 20;
const MAX_PER_RUN = 60;

/** Posts pending alerts (or only `key`). Never throws for a failed post. */
export async function dispatchAlerts(opts: { key?: string } = {}, deps: AlertDeps = {}): Promise<AlertDispatch> {
  const result: AlertDispatch = { alertsPosted: 0, alertsRetry: 0, alertsFailed: 0 };
  if (!(deps.enabled ?? pilotAlertsOn())) return { ...result, alertsOff: true };
  const alerts = deps.alerts ?? new MakeAlerts();
  const service = deps.service ?? withService;

  let claimed = 0;
  while (claimed < MAX_PER_RUN) {
    const batch = await service((db) => claimPendingAlerts(db, Math.min(BATCH, MAX_PER_RUN - claimed), opts.key));
    if (batch.length === 0) break;
    claimed += batch.length;
    for (const row of batch) {
      const posted = await alerts.post({ text: row.text });
      if (posted.ok) {
        await service((db) => markAlertSent(db, row.id));
        result.alertsPosted++;
      } else {
        const outcome = await service((db) => markAlertFailed(db, row.id, posted.code));
        if (outcome === "failed") result.alertsFailed++;
        else result.alertsRetry++;
        console.error(`[alerts] post failed: ${posted.code}`);
      }
    }
    if (opts.key) break;
  }
  return result;
}

/** Posts one just-queued alert now; the sweep picks it up if this fails. */
export async function dispatchAlertNow(key: string | null, deps: AlertDeps = {}): Promise<void> {
  if (!key) return;
  await dispatchAlerts({ key }, deps).catch(() => console.error("[alerts] dispatch failed"));
}
