/** Data access — care.data_requests (TP72), POPIA requests. */
import { randomUUID } from "node:crypto";
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { DataRequestRow } from "@/lib/types/database";

export type AdminDataRequestRow = Pick<DataRequestRow, "id" | "kind" | "received_on" | "closed_at"> & {
  email: string | null;
};
import type { DataRequestKind } from "@/lib/domain/member";

/**
 * Logs her request the day it arrives (`withUser`: RLS lets her add her own
 * only). The id is made here, not with `returning`, like consent rows.
 */
export async function insertDataRequest(
  db: Db,
  input: { userId: string; kind: DataRequestKind; details: string | null },
): Promise<string> {
  const id = randomUUID();
  await run(
    db,
    `insert into care.data_requests (id, user_id, kind, details) values ($1, $2, $3, $4)`,
    [id, input.userId, input.kind, input.details],
  );
  return id;
}

/** Open requests that arrived on or before `receivedBy` and have not been alerted (service client). */
export function openRequestsToAlert(
  db: Db,
  receivedBy: string,
): Promise<Pick<DataRequestRow, "id" | "kind" | "received_on">[]> {
  return all(
    db,
    `select id, kind, received_on from care.data_requests
      where closed_at is null and alerted_at is null and received_on <= $1::date
      order by received_on, id
      limit 50`,
    [receivedBy],
  );
}

/** Records that the 25-day alert went out (service client). True only the first time. */
export async function markRequestAlerted(db: Db, id: string): Promise<boolean> {
  return (await run(db, `update care.data_requests set alerted_at = now() where id = $1 and alerted_at is null`, [id])) === 1;
}

/**
 * Every request for /admin/data-requests, open first (oldest first), then
 * closed (latest closed first). Her email from her account, so the team can
 * reply; null when the account is gone. Under an admin identity (`withUser`):
 * RLS lets admins read requests and users.
 */
export function listDataRequestsForAdmin(db: Db): Promise<AdminDataRequestRow[]> {
  return all<AdminDataRequestRow>(
    db,
    `select r.id, r.kind, r.received_on::text as received_on, r.closed_at, u.email
       from care.data_requests r
       left join web.users u on u.id = r.user_id
      order by (r.closed_at is null) desc, r.received_on, r.closed_at desc, r.id`,
  );
}

/** "Mark answered": sets closed_at once (admin, `withUser`). True only the first time. */
export async function closeDataRequest(db: Db, id: string): Promise<boolean> {
  return (await run(db, `update care.data_requests set closed_at = now() where id = $1 and closed_at is null`, [id])) === 1;
}
