/** Data access — research.visitors (service role only). */
import type { Db } from "@/server/db/pool";
import { one } from "@/server/db/sql";
import type { VisitorRow } from "@/lib/types/database";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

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
