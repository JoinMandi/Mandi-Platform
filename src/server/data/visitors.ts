/** Data access — research.visitors (service role only). */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { VisitorRow } from "@/lib/types/database";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";
import type { PaidReason } from "@/lib/domain/joining";

export type NewVisitor = {
  visitor_id: string;
  price_group: PriceGroup;
  source: Source;
  landing_path: string | null;
  landing_host: string | null;
};

/**
 * Inserts the visitor the first time and returns the stored row. A second
 * call never changes her price group or first-touch source.
 */
export async function ensureVisitorRow(db: Db, visitor: NewVisitor): Promise<VisitorRow> {
  const inserted = await one<VisitorRow>(
    db,
    `insert into research.visitors
       (visitor_id, price_group, source, landing_path, landing_host)
     values ($1,$2,$3,$4,$5)
     on conflict (visitor_id) do nothing
     returning *`,
    [
      visitor.visitor_id,
      visitor.price_group,
      visitor.source,
      visitor.landing_path,
      visitor.landing_host,
    ],
  );
  if (inserted) return inserted;
  const stored = await findVisitor(db, visitor.visitor_id);
  if (!stored) throw new Error("visitor vanished between insert and read");
  return stored;
}

export async function findVisitor(db: Db, visitorId: string): Promise<VisitorRow | null> {
  return one<VisitorRow>(
    db,
    `select * from research.visitors where visitor_id = $1`,
    [visitorId],
  );
}

/**
 * Links her visitor to the account she just made. A visitor already linked
 * to someone else is left alone (false); linking her again is a no-op (true).
 */
export async function linkVisitorToUser(db: Db, visitorId: string, userId: string): Promise<boolean> {
  const row = await one<{ visitor_id: string }>(
    db,
    `update research.visitors set user_id = $2
      where visitor_id = $1 and (user_id is null or user_id = $2)
      returning visitor_id`,
    [visitorId, userId],
  );
  return row !== null;
}

/** Her visitor, by pilot number (service client). */
export async function findVisitorByPilotNo(db: Db, pilotNo: number): Promise<VisitorRow | null> {
  return one<VisitorRow>(db, `select * from research.visitors where pilot_no = $1`, [pilotNo]);
}

/** Her visitor, found from her account (on another device, or after cookies were cleared). */
export async function findVisitorByUser(db: Db, userId: string): Promise<VisitorRow | null> {
  return one<VisitorRow>(db, `select * from research.visitors where user_id = $1`, [userId]);
}

/** What matters most to her right now (TP34). Her latest choice wins. */
export async function setPaidReason(db: Db, visitorId: string, reason: PaidReason): Promise<void> {
  await run(
    db,
    `update research.visitors set paid_reason = $2, paid_reason_at = now()
      where visitor_id = $1`,
    [visitorId, reason],
  );
}

/**
 * Her pilot number (P-0142): given once, the first time this is called for
 * her, and the same number every time after. COALESCE only draws from the
 * sequence when she has none.
 */
export async function assignPilotNo(db: Db, visitorId: string): Promise<number | null> {
  const row = await one<{ pilot_no: number }>(
    db,
    `update research.visitors
        set pilot_no = coalesce(pilot_no, nextval('research.pilot_no_seq')::int)
      where visitor_id = $1
      returning pilot_no`,
    [visitorId],
  );
  return row?.pilot_no ?? null;
}
