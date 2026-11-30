/** Data access — research.journey_events (service role only). */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { JourneyEventRow } from "@/lib/types/database";
import type { JourneyStep } from "@/lib/domain/journey";
import type { PriceGroup } from "@/lib/domain/price-group";

/**
 * Serialises journey writes for one visitor until the transaction ends, so
 * two concurrent moves cannot both read the same "last step".
 */
export async function lockVisitorJourney(db: Db, visitorId: string): Promise<void> {
  await run(db, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `journey:${visitorId}`,
  ]);
}

/** Her latest journey event, or null before she has joined. */
export async function lastJourneyEvent(
  db: Db,
  visitorId: string,
): Promise<JourneyEventRow | null> {
  return one<JourneyEventRow>(
    db,
    `select * from research.journey_events
     where visitor_id = $1
     order by occurred_at desc, id desc
     limit 1`,
    [visitorId],
  );
}

export async function insertJourneyEvent(
  db: Db,
  event: {
    visitor_id: string;
    from_step: JourneyStep | null;
    step: JourneyStep;
    price_group: PriceGroup;
    meta?: Record<string, unknown>;
  },
): Promise<JourneyEventRow> {
  const row = await one<JourneyEventRow>(
    db,
    `insert into research.journey_events (visitor_id, from_step, step, price_group, meta)
     values ($1,$2,$3,$4,$5)
     returning *`,
    [event.visitor_id, event.from_step, event.step, event.price_group, event.meta ?? {}],
  );
  if (!row) throw new Error("journey event insert returned no row");
  return row;
}

/** Her latest event at one step (for example `paid`), or null. */
export async function lastJourneyEventAt(
  db: Db,
  visitorId: string,
  step: JourneyStep,
): Promise<JourneyEventRow | null> {
  return one<JourneyEventRow>(
    db,
    `select * from research.journey_events
     where visitor_id = $1 and step = $2
     order by occurred_at desc, id desc
     limit 1`,
    [visitorId, step],
  );
}
