/**
 * Data access — web.pilot_alerts (service role only). The #pilot-alerts
 * outbox: queued once by key, claimed, posted to Make, marked sent.
 */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { PilotAlertRow } from "@/lib/types/database";

/** After this many failed posts an alert stops being retried. */
export const MAX_ALERT_ATTEMPTS = 5;

export type ClaimedAlert = Pick<PilotAlertRow, "id" | "idempotency_key" | "text" | "attempts">;

/** Queues one alert. The same key a second time does nothing (false). */
export async function enqueuePilotAlert(db: Db, key: string, text: string): Promise<boolean> {
  const n = await run(
    db,
    `insert into web.pilot_alerts (idempotency_key, text) values ($1, $2)
     on conflict (idempotency_key) do nothing`,
    [key, text],
  );
  return n > 0;
}

/**
 * Moves up to `limit` pending alerts to `sending` and returns them, oldest
 * first. SKIP LOCKED: two sweeps never claim the same alert.
 */
export function claimPendingAlerts(db: Db, limit: number, key?: string): Promise<ClaimedAlert[]> {
  return all<ClaimedAlert>(
    db,
    `update web.pilot_alerts a
        set status = 'sending', claimed_at = now(), attempts = a.attempts + 1
      where a.id in (
              select id from web.pilot_alerts
               where status = 'pending' and ($2::text is null or idempotency_key = $2)
               order by id
               limit $1
               for update skip locked)
      returning a.id, a.idempotency_key, a.text, a.attempts`,
    [limit, key ?? null],
  );
}

export async function markAlertSent(db: Db, id: number): Promise<void> {
  await run(db, `update web.pilot_alerts set status = 'sent', sent_at = now(), last_error = null where id = $1`, [id]);
}

/** Back to pending for the next sweep, or failed after the last attempt. `code` is a short code only. */
export async function markAlertFailed(db: Db, id: number, attempts: number, code: string): Promise<void> {
  await run(
    db,
    `update web.pilot_alerts set status = $2, last_error = $3 where id = $1`,
    [id, attempts >= MAX_ALERT_ATTEMPTS ? "failed" : "pending", code.slice(0, 60)],
  );
}
