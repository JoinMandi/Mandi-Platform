/**
 * Data access — matching (TP66). Service role only: it reads the research
 * schema. Returns pilot numbers, price groups, languages and times; the only
 * personal field is her email in `findMatchCandidate`, which goes to the
 * TP37 outbox row and never to the screen.
 */
import type { Db } from "@/server/db/pool";
import { all, one } from "@/server/db/sql";
import type { JourneyStep } from "@/lib/domain/journey";
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";

/** Her latest journey step, per visitor. */
const LAST_STEP = `
  select distinct on (visitor_id) visitor_id, step
    from research.journey_events
   order by visitor_id, occurred_at desc, id desc`;

/** Her latest C3 row, per visitor. */
const LAST_C3 = `
  select distinct on (visitor_id) visitor_id, action, language_code
    from care.consent_records
   where consent_code = 'C3' and visitor_id is not null
   order by visitor_id, recorded_at desc, id`;

/** When her payment was recorded (latest, in case of a retry). */
const PAID_AT = `
  select visitor_id, max(occurred_at) as paid_at
    from research.journey_events
   where step = 'paid'
   group by visitor_id`;

export interface QueueRow {
  visitor_id: string;
  pilot_no: number | null;
  price_group: PriceGroup;
  /** ISO timestamp. */
  paid_at: string;
  /** The language she gave C3 in. */
  lang: string | null;
}

/**
 * Women waiting for a doctor, oldest payment first: her journey is at `paid`,
 * she chose "See a doctor" and her latest C3 is a grant.
 */
export function listMatchQueue(db: Db): Promise<QueueRow[]> {
  return all<QueueRow>(
    db,
    `with last as (${LAST_STEP}), c3 as (${LAST_C3}), paid as (${PAID_AT})
     select v.visitor_id, v.pilot_no, v.price_group, paid.paid_at, c3.language_code as lang
       from research.visitors v
       join last  on last.visitor_id = v.visitor_id
       join c3    on c3.visitor_id   = v.visitor_id
       join paid  on paid.visitor_id = v.visitor_id
      where last.step = 'paid' and v.paid_reason = 'doctor' and c3.action = 'granted'
      order by paid.paid_at asc, v.visitor_id`,
  );
}

export interface MatchCandidate {
  visitor_id: string;
  pilot_no: number;
  price_group: PriceGroup;
  step: JourneyStep | null;
  paid_reason: PaidReason | null;
  c3_granted: boolean;
  /** Her account email, for TP37 only. Never shown or logged. */
  email: string | null;
  /** Her account language (Stage 8a: her emails follow the language she chose on Me). */
  language_code: string | null;
}

/** One woman by pilot number, with what matching needs to check. */
export function findMatchCandidate(db: Db, pilotNo: number): Promise<MatchCandidate | null> {
  return one<MatchCandidate>(
    db,
    `with c3 as (${LAST_C3})
     select v.visitor_id, v.pilot_no, v.price_group, v.paid_reason,
            (select step from research.journey_events e
              where e.visitor_id = v.visitor_id
              order by occurred_at desc, id desc limit 1) as step,
            coalesce(c3.action = 'granted', false) as c3_granted,
            u.email, u.language_code
       from research.visitors v
       left join c3 on c3.visitor_id = v.visitor_id
       left join web.users u on u.id = v.user_id
      where v.pilot_no = $1`,
    [pilotNo],
  );
}

export interface MatchingDoctorRow {
  id: string;
  name: string;
  languages: string[] | null;
  town: string | null;
  intro: string | null;
  fee_from: number | null;
  fee_to: number | null;
  /** Members matched with her whose journey is still going. */
  active: number;
}

/** Published doctors, with how many active members each has. */
export function listMatchingDoctors(db: Db): Promise<MatchingDoctorRow[]> {
  return all<MatchingDoctorRow>(
    db,
    `with last as (${LAST_STEP}),
          her_doctor as (
            select distinct on (visitor_id) visitor_id, meta->>'doctor_id' as doctor_id
              from research.journey_events
             where step = 'matched'
             order by visitor_id, occurred_at desc, id desc)
     select d.id, d.name, d.languages, d.town, d.intro, d.fee_from, d.fee_to,
            (select count(*) from her_doctor h join last l on l.visitor_id = h.visitor_id
              where h.doctor_id = d.id::text
                and l.step in ('matched','booked','attended','no_show','checkin_6week','checkin_4month'))::int as active
       from web.doctor_profiles d
      where d.published
      order by d.name`,
  );
}

export function findMatchingDoctor(db: Db, id: string): Promise<MatchingDoctorRow | null> {
  return one<MatchingDoctorRow>(
    db,
    `select id, name, languages, town, intro, fee_from, fee_to, 0 as active
       from web.doctor_profiles where id = $1 and published`,
    [id],
  );
}

/** The doctor she was matched with, from her latest `matched` step (service client). */
export function matchedDoctorFor(db: Db, visitorId: string): Promise<{ id: string; name: string; town: string | null } | null> {
  return one(
    db,
    `select d.id, d.name, d.town
       from (select meta->>'doctor_id' as doctor_id from research.journey_events
              where visitor_id = $1 and step = 'matched'
              order by occurred_at desc, id desc limit 1) m
       join web.doctor_profiles d on d.id::text = m.doctor_id`,
    [visitorId],
  );
}

/** The id of the doctor she is matched with now, from her latest `matched` step (service client). */
export async function matchedDoctorIdFor(db: Db, visitorId: string): Promise<string | null> {
  const row = await one<{ doctor_id: string | null }>(
    db,
    `select meta->>'doctor_id' as doctor_id from research.journey_events
      where visitor_id = $1 and step = 'matched'
      order by occurred_at desc, id desc limit 1`,
    [visitorId],
  );
  return row?.doctor_id ?? null;
}

export interface MatchedRow {
  visitor_id: string;
  user_id: string | null;
  pilot_no: number | null;
  step: JourneyStep;
  doctor_id: string;
  doctor_name: string;
  /** Her next booked appointment with that doctor (ISO), if any. */
  next_at: string | null;
  next_kind: string | null;
}

/**
 * Women matched with a doctor whose journey is still going, for "Record an
 * appointment" on /admin/matching: pilot IDs, doctors and times only.
 */
export function listMatched(db: Db): Promise<MatchedRow[]> {
  return all<MatchedRow>(
    db,
    `with last as (${LAST_STEP}),
          her_doctor as (
            select distinct on (visitor_id) visitor_id, meta->>'doctor_id' as doctor_id
              from research.journey_events
             where step = 'matched'
             order by visitor_id, occurred_at desc, id desc)
     select v.visitor_id, v.user_id, v.pilot_no, last.step, d.id as doctor_id, d.name as doctor_name,
            n.starts_at as next_at, n.kind as next_kind
       from research.visitors v
       join last on last.visitor_id = v.visitor_id
       join her_doctor h on h.visitor_id = v.visitor_id
       join web.doctor_profiles d on d.id::text = h.doctor_id
       left join lateral (
         select a.starts_at, a.kind from care.appointments a
          where a.user_id = v.user_id and a.doctor_id = d.id and a.status = 'booked' and a.starts_at > now()
          order by a.starts_at limit 1) n on true
      where last.step in ('matched','booked','attended','no_show','checkin_6week','checkin_4month')
      order by v.pilot_no nulls last`,
  );
}
