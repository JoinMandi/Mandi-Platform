/**
 * Data access — care.sooner_requests (TP44b): why she wants to see her doctor
 * sooner. Her own rows, and hers through a live doctor link (RLS).
 */
import type { Db } from "@/server/db/pool";
import { all } from "@/server/db/sql";
import type { SoonerReason } from "@/lib/domain/appointments";
import type { SoonerRequestRow } from "@/lib/types/database";

export async function insertSoonerRequest(db: Db, userId: string, reason: SoonerReason, note: string | null): Promise<void> {
  await db.query(`insert into care.sooner_requests (user_id, reason, note) values ($1,$2,$3)`, [userId, reason, note]);
}

export function soonerRequestsFor(db: Db, userId: string): Promise<SoonerRequestRow[]> {
  return all<SoonerRequestRow>(
    db,
    `select * from care.sooner_requests where user_id = $1 order by created_at desc limit 10`,
    [userId],
  );
}
