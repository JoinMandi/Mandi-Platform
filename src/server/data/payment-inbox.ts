/**
 * Data access — web.payment_webhook_inbox (service role only).
 *
 * A signed event is stored once by (provider, event_id); a replay inserts
 * nothing. Processing claims a row atomically, so the immediate processing and
 * the sweep can't both act on it, and marks it processed when done.
 */
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import type { PaymentInboxRow } from "@/lib/types/database";
import type { WebhookSummary } from "@/lib/domain/payment";

/** Returns the new row's id, or null when this event was already stored. */
export async function insertInboxEvent(
  db: Db,
  event: {
    provider: PaymentInboxRow["provider"];
    event_id: string;
    event_type: string;
    reference: string | null;
    summary: WebhookSummary;
  },
): Promise<number | null> {
  const row = await one<{ id: string }>(
    db,
    `insert into web.payment_webhook_inbox (provider, event_id, event_type, reference, summary)
     values ($1, $2, $3, $4, $5::jsonb)
     on conflict (provider, event_id) do nothing
     returning id`,
    [event.provider, event.event_id, event.event_type, event.reference, JSON.stringify(event.summary)],
  );
  return row ? Number(row.id) : null;
}

/** A claim lapses after this long, so a crashed worker's row is picked up again. */
export const CLAIM_TIMEOUT_SECONDS = 120;

/**
 * Claims one unprocessed row. Null when it is processed, missing, or claimed
 * by someone else within the last CLAIM_TIMEOUT_SECONDS.
 */
export async function claimInboxEvent(db: Db, id: number): Promise<PaymentInboxRow | null> {
  return one<PaymentInboxRow>(
    db,
    `update web.payment_webhook_inbox
        set claimed_at = now(), attempts = attempts + 1
      where id = $1
        and processed_at is null
        and (claimed_at is null or claimed_at < now() - make_interval(secs => $2))
      returning *`,
    [id, CLAIM_TIMEOUT_SECONDS],
  );
}

export async function markInboxProcessed(db: Db, id: number, result: string): Promise<void> {
  await run(
    db,
    `update web.payment_webhook_inbox set processed_at = now(), result = $2 where id = $1`,
    [id, result.slice(0, 60)],
  );
}

/** Lets a row that failed to process be claimed again by the next sweep. */
export async function releaseInboxEvent(db: Db, id: number, result: string): Promise<void> {
  await run(
    db,
    `update web.payment_webhook_inbox set claimed_at = null, result = $2 where id = $1 and processed_at is null`,
    [id, result.slice(0, 60)],
  );
}

/** Unprocessed rows for the sweep, oldest first. */
export async function unprocessedInboxIds(db: Db, limit: number): Promise<number[]> {
  const rows = await all<{ id: string }>(
    db,
    `select id from web.payment_webhook_inbox
      where processed_at is null
      order by id
      limit $1`,
    [limit],
  );
  return rows.map((r) => Number(r.id));
}
