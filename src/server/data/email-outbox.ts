/**
 * Data access — web.email_outbox.
 *
 * `enqueueEmail` runs on the caller's transaction (app role is fine: it may
 * insert a pending row and nothing else). Everything else is the dispatcher's
 * and needs a `withService` client.
 */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { EmailOutboxRow } from "@/lib/types/database";

export type ClaimedEmail = Pick<
  EmailOutboxRow,
  "id" | "idempotency_key" | "template" | "language_code" | "to_address" | "params" | "attempts"
>;

/** After this many failed sends a row stops being retried and its address and params are cleared. */
export const MAX_ATTEMPTS = 5;

/**
 * Queues one email. A second call with the same key does nothing, so a retried
 * request can't queue the email twice. No RETURNING and no conflict target:
 * both need SELECT, and the app role can't read the table. The key is the
 * only unique column a caller sets, so a bare DO NOTHING means the same.
 */
export async function enqueueEmail(
  db: Db,
  row: Pick<EmailOutboxRow, "idempotency_key" | "template" | "language_code"> & {
    to_address: string;
    params?: EmailOutboxRow["params"];
  },
): Promise<boolean> {
  const n = await run(
    db,
    `insert into web.email_outbox (idempotency_key, template, language_code, to_address, params)
     values ($1, $2, $3, $4, $5::jsonb)
     on conflict do nothing`,
    [
      row.idempotency_key,
      row.template,
      row.language_code,
      row.to_address,
      row.params && Object.keys(row.params).length > 0 ? JSON.stringify(row.params) : null,
    ],
  );
  return n > 0;
}

/**
 * Moves up to `limit` pending rows to `sending` and returns them. SKIP LOCKED
 * means two sweeps running at once never claim the same row, and a claimed row
 * is never claimed again, so each email is sent at most once.
 */
export function claimPendingEmails(db: Db, limit: number, key?: string): Promise<ClaimedEmail[]> {
  return all<ClaimedEmail>(
    db,
    `update web.email_outbox o
        set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
      where o.id in (
              select id from web.email_outbox
               where status = 'pending'
                 and (claimed_at is null or claimed_at < now() - interval '10 minutes')
                 and ($2::text is null or idempotency_key = $2)
               order by id
               limit $1
               for update skip locked)
     returning o.id, o.idempotency_key, o.template, o.language_code, o.to_address, o.params, o.attempts`,
    [limit, key ?? null],
  );
}

/** Marks a claimed row sent and clears its address and params. */
export async function markEmailSent(db: Db, id: number, messageId: string): Promise<void> {
  await run(
    db,
    `update web.email_outbox
        set status = 'sent', sent_at = now(), to_address = null, params = null,
            provider_message_id = $2, last_error = null
      where id = $1 and status = 'sending'`,
    [id, messageId || null],
  );
}

/**
 * A failed send goes back to pending until MAX_ATTEMPTS, then stops as
 * `failed` with its address and params cleared. It keeps its claimed_at, so
 * it waits ten minutes (the next sweep) before it is tried again. `final`
 * stops it straight away (a row that can never render). `code` is AWS's error
 * code, or our own, never a message.
 */
export async function markEmailFailed(
  db: Db,
  id: number,
  code: string,
  opts: { final?: boolean } = {},
): Promise<"retry" | "failed"> {
  const rows = await all<{ status: string }>(
    db,
    `update web.email_outbox
        set status      = case when attempts >= $3 or $4 then 'failed' else 'pending' end,
            to_address  = case when attempts >= $3 or $4 then null else to_address end,
            params      = case when attempts >= $3 or $4 then null else params end,
            last_error  = left($2, 100)
      where id = $1 and status = 'sending'
     returning status`,
    [id, code, MAX_ATTEMPTS, opts.final ?? false],
  );
  return rows[0]?.status === "failed" ? "failed" : "retry";
}

/** POPIA erasure: any row still holding her address (service). */
export async function deleteOutboxByEmail(db: Db, email: string): Promise<void> {
  await run(db, `delete from web.email_outbox where lower(to_address) = lower($1)`, [email]);
}
