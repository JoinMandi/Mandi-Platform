/**
 * Data access — the weekly funnel and H1 (TP70, TP70b). Service role only:
 * it reads the research schema. Read only. Counts are of women, not rows:
 * a run is hers by visitor, else by account, else the run itself.
 *
 * Nothing here returns a name, email, score or answer: only counts, price
 * groups, sources, languages, what she chose and times.
 */
import type { Db } from "@/server/db/pool";
import { all, count } from "@/server/db/sql";
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

const WOMAN = `coalesce(r.visitor_id::text, r.user_id::text, r.id::text)`;

/** Women who started a questionnaire in [start, end). */
export function startedCount(db: Db, start: Date, end: Date): Promise<number> {
  return count(
    db,
    `select count(distinct ${WOMAN}) as n from web.questionnaire_runs r
      where r.started_at >= $1 and r.started_at < $2`,
    [start, end],
  );
}

/** Women who completed a questionnaire before `end` (the progress bar). */
export function completedBefore(db: Db, end: Date): Promise<number> {
  return count(
    db,
    `select count(distinct ${WOMAN}) as n from web.questionnaire_runs r
      where r.status = 'submitted' and r.submitted_at < $1`,
    [end],
  );
}

export interface CompletedRow {
  source: Source | null;
  arrived_at: Date;
  /** The language she gave C1 in. */
  language_code: string | null;
}

/**
 * One row per woman who completed in [start, end): her first-touch source,
 * when she first arrived (for the kykNET night), and her language.
 */
export function completedInWeek(db: Db, start: Date, end: Date): Promise<CompletedRow[]> {
  return all<CompletedRow>(
    db,
    `select distinct on (r.woman) r.source,
            coalesce(v.first_seen_at, r.started_at) as arrived_at,
            lang.language_code
       from (select r.*, ${WOMAN} as woman from web.questionnaire_runs r
              where r.status = 'submitted' and r.submitted_at >= $1 and r.submitted_at < $2) r
       left join research.visitors v on v.visitor_id = r.visitor_id
       left join lateral (
         select c.language_code from care.consent_records c
          where c.consent_code = 'C1'
            and ((r.visitor_id is not null and c.visitor_id = r.visitor_id)
              or (r.user_id is not null and c.user_id = r.user_id))
          order by c.recorded_at desc limit 1
       ) lang on true
      order by r.woman, r.submitted_at asc`,
    [start, end],
  );
}

/** Women who asked for their results by email (C6) in [start, end). */
export function downloadedCount(db: Db, start: Date, end: Date): Promise<number> {
  return count(
    db,
    `select count(distinct coalesce(visitor_id::text, user_id::text, id::text)) as n
       from care.consent_records
      where consent_code = 'C6' and action = 'granted'
        and recorded_at >= $1 and recorded_at < $2`,
    [start, end],
  );
}

/** Women who saw the paywall in [start, end), by price group. */
export function paywallByGroup(db: Db, start: Date, end: Date): Promise<Array<{ price_group: PriceGroup; n: number }>> {
  return all(
    db,
    `select price_group, count(distinct visitor_id)::int as n
       from research.journey_events
      where step = 'paywall_seen' and occurred_at >= $1 and occurred_at < $2
      group by price_group`,
    [start, end],
  );
}

export interface PaidRow {
  price_group: PriceGroup;
  paid_reason: PaidReason | null;
  paid_at: Date;
  /** Her first `matched`, if any. */
  matched_at: Date | null;
  /** On the doctor path: chose "See a doctor" and her latest C3 is granted, or already matched. */
  doctor_path: boolean;
}

/** One row per woman whose first payment was in [start, end). */
export function paidInWeek(db: Db, start: Date, end: Date): Promise<PaidRow[]> {
  return all<PaidRow>(
    db,
    `select v.price_group, v.paid_reason, p.paid_at, m.matched_at,
            (m.matched_at is not null
              or (v.paid_reason = 'doctor' and coalesce(c3.action = 'granted', false))) as doctor_path
       from (select visitor_id, min(occurred_at) as paid_at
               from research.journey_events where step = 'paid'
              group by visitor_id) p
       join research.visitors v on v.visitor_id = p.visitor_id
       left join lateral (
         select min(occurred_at) as matched_at from research.journey_events e
          where e.visitor_id = p.visitor_id and e.step = 'matched'
       ) m on true
       left join lateral (
         select action from care.consent_records c
          where c.visitor_id = p.visitor_id and c.consent_code = 'C3'
          order by recorded_at desc limit 1
       ) c3 on true
      where p.paid_at >= $1 and p.paid_at < $2`,
    [start, end],
  );
}

export interface PaywallRow {
  price_group: PriceGroup;
  first_seen: Date;
  first_paid: Date | null;
}

/** For H1: every woman who has seen the paywall, when first, and when she first paid. */
export function paywallWomen(db: Db): Promise<PaywallRow[]> {
  return all<PaywallRow>(
    db,
    `select price_group,
            min(occurred_at) filter (where step = 'paywall_seen') as first_seen,
            min(occurred_at) filter (where step = 'paid') as first_paid
       from research.journey_events
      group by visitor_id, price_group
     having min(occurred_at) filter (where step = 'paywall_seen') is not null`,
  );
}
