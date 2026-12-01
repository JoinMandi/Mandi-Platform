/**
 * Data access — matching (TP66). Service role only: it reads the research
 * schema (visitors, journey events) and the consent ledger.
 *
 * Who is in the queue: her latest journey step is `paid`, she chose "See a
 * doctor" (paid_reason = 'doctor'), and her latest C3 is granted. The same
 * rule as `inMatchingQueue` (src/lib/domain/matching.ts). Nothing here reads
 * her name, email, phone, score or answers, except `memberEmail`, which only
 * the match itself uses to address "Meet your doctor".
 */
import type { Db } from "@/server/db/pool";
import { all, one } from "@/server/db/sql";
import type { DoctorRow, VisitorRow } from "@/lib/types/database";
import type { PriceGroup } from "@/lib/domain/price-group";

/** One woman waiting to be matched. */
export interface QueueRow {
  visitor_id: string;
  pilot_number: number;
  price_group: PriceGroup;
  paid_at: Date;
  /** The language she gave C3 in: "en" or "af". */
  language_code: string | null;
}

/** Her latest journey event and latest C3, as lateral joins on research.visitors `v`. */
const LATEST = `
  join lateral (
    select step, occurred_at from research.journey_events e
     where e.visitor_id = v.visitor_id
     order by occurred_at desc, id desc limit 1
  ) last on true
  join lateral (
    select action, language_code from care.consent_records c
     where c.visitor_id = v.visitor_id and c.consent_code = 'C3'
     order by recorded_at desc limit 1
  ) c3 on true`;

const IN_QUEUE = `last.step = 'paid' and v.paid_reason = 'doctor' and c3.action = 'granted' and v.pilot_number is not null`;

/** The queue, oldest payment first. */
export async function matchingQueue(db: Db): Promise<QueueRow[]> {
  return all<QueueRow>(
    db,
    `select v.visitor_id, v.pilot_number, v.price_group, last.occurred_at as paid_at, c3.language_code
       from research.visitors v ${LATEST}
      where ${IN_QUEUE}
      order by last.occurred_at asc, v.pilot_number asc`,
  );
}

/** Women in the queue who paid more than `minutes` ago (the match-overdue job). */
export async function overdueMatches(db: Db, minutes: number): Promise<QueueRow[]> {
  return all<QueueRow>(
    db,
    `select v.visitor_id, v.pilot_number, v.price_group, last.occurred_at as paid_at, c3.language_code
       from research.visitors v ${LATEST}
      where ${IN_QUEUE} and last.occurred_at < now() - make_interval(mins => $1)
      order by last.occurred_at asc`,
    [minutes],
  );
}

/** One queue member by pilot number, or null if she is not (or no longer) in the queue. */
export async function queueMemberByPilotNumber(
  db: Db,
  pilotNumber: number,
): Promise<(QueueRow & Pick<VisitorRow, "user_id">) | null> {
  return one(
    db,
    `select v.visitor_id, v.pilot_number, v.price_group, v.user_id,
            last.occurred_at as paid_at, c3.language_code
       from research.visitors v ${LATEST}
      where v.pilot_number = $1 and ${IN_QUEUE}`,
    [pilotNumber],
  );
}

/** Her visitor id from her pilot number (to take her journey lock before checking the queue). */
export async function visitorIdForPilot(db: Db, pilotNumber: number): Promise<{ visitor_id: string } | null> {
  return one(db, `select visitor_id from research.visitors where pilot_number = $1`, [pilotNumber]);
}

export type MatchingDoctor = Pick<
  DoctorRow,
  "id" | "name" | "languages" | "town" | "intro" | "fee_from_rand" | "fee_to_rand"
> & { active: number };

/**
 * Published doctors, with how many women each has now: matched to them (her
 * latest `matched` event names the doctor) and not yet complete or cancelled.
 */
export async function matchingDoctors(db: Db): Promise<MatchingDoctor[]> {
  return all<MatchingDoctor>(
    db,
    `with latest_match as (
       select distinct on (visitor_id) visitor_id, meta->>'doctor_id' as doctor_id
         from research.journey_events
        where step = 'matched'
        order by visitor_id, occurred_at desc, id desc
     ), current as (
       select distinct on (visitor_id) visitor_id, step
         from research.journey_events
        order by visitor_id, occurred_at desc, id desc
     )
     select d.id, d.name, d.languages, d.town, d.intro, d.fee_from_rand, d.fee_to_rand,
            count(c.visitor_id)::int as active
       from web.doctor_profiles d
       left join latest_match m on m.doctor_id = d.id::text
       left join current c on c.visitor_id = m.visitor_id
                          and c.step not in ('complete','cancelled')
      where d.published
      group by d.id
      order by d.name asc`,
  );
}

/** One published doctor, for the match. */
export async function matchingDoctor(db: Db, id: string): Promise<MatchingDoctor | null> {
  const doctors = await all<MatchingDoctor>(
    db,
    `select id, name, languages, town, intro, fee_from_rand, fee_to_rand, 0 as active
       from web.doctor_profiles where id = $1 and published`,
    [id],
  );
  return doctors[0] ?? null;
}

/** Her account email, to address "Meet your doctor". Never logged. */
export async function memberEmail(db: Db, userId: string): Promise<string | null> {
  const row = await one<{ email: string | null }>(db, `select email from web.users where id = $1`, [userId]);
  return row?.email ?? null;
}
