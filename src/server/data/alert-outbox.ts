/**
 * Data access — web.alert_outbox (0014), service role only. One #pilot-alerts
 * post per idempotency key. Same claim pattern as the email outbox: a claimed
 * row is never claimed twice, so each alert is posted at most once. The text
 * is never logged.
 */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { AlertKind, AlertOutboxRow } from "@/lib/types/database";

export const MAX_ALERT_ATTEMPTS = 5;

/** Queues an alert once. False when this key was queued before. */
export async function enqueueAlert(
  db: Db,
  alert: { idempotency_key: string; kind: AlertKind; text: string },
): Promise<boolean> {
  const inserted = await run(
    db,
    `insert into web.alert_outbox (idempotency_key, kind, text)
     values ($1,$2,$3)
     on conflict (idempotency_key) do nothing`,
    [alert.idempotency_key, alert.kind, alert.text],
  );
  return inserted > 0;
}

export type ClaimedAlert = Pick<AlertOutboxRow, "id" | "idempotency_key" | "text" | "attempts">;

/** Moves up to `limit` pending rows (or only `key`) to `sending` and returns them. */
export function claimPendingAlerts(db: Db, limit: number, key?: string): Promise<ClaimedAlert[]> {
  return all<ClaimedAlert>(
    db,
    `update web.alert_outbox o
        set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
      where o.id in (
              select id from web.alert_outbox
               where status = 'pending'
                 and (claimed_at is null or claimed_at < now() - interval '10 minutes')
                 and ($2::text is null or idempotency_key = $2)
               order by id
               limit $1
               for update skip locked)
     returning o.id, o.idempotency_key, o.text, o.attempts`,
    [limit, key ?? null],
  );
}

export async function markAlertSent(db: Db, id: number): Promise<void> {
  await run(
    db,
    `update web.alert_outbox set status = 'sent', sent_at = now(), last_error = null
      where id = $1 and status = 'sending'`,
    [id],
  );
}

/** Back to pending until MAX_ALERT_ATTEMPTS, then `failed`. `code` is short, never the provider's reply. */
export async function markAlertFailed(db: Db, id: number, code: string): Promise<"retry" | "failed"> {
  const rows = await all<{ status: string }>(
    db,
    `update web.alert_outbox
        set status = case when attempts >= $3 then 'failed' else 'pending' end,
            last_error = left($2, 100)
      where id = $1 and status = 'sending'
     returning status`,
    [id, code, MAX_ALERT_ATTEMPTS],
  );
  return rows[0]?.status === "failed" ? "failed" : "retry";
}
