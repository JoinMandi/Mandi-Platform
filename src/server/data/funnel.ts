/**
 * Data access — the weekly funnel and H1 (TP70, TP70b). Service role only:
 * it reads the research schema. Times, sources, languages, price groups and
 * joining choices only: nothing that names her and no answers.
 */
import type { Db } from "@/server/db/pool";
import { all } from "@/server/db/sql";
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

export interface RunFactRow {
  started_at: string;
  submitted_at: string | null;
  source: Source | null;
  first_seen_at: string | null;
  /** The language of her latest C1 before the run. */
  lang: string | null;
}

/** Timestamps are ISO strings. Every questionnaire run, with her first visit and the language she gave C1 in. */
export function listRunFacts(db: Db): Promise<RunFactRow[]> {
  return all<RunFactRow>(
    db,
    `select r.started_at, r.submitted_at, r.source, v.first_seen_at,
            (select c.language_code from care.consent_records c
              where c.visitor_id = r.visitor_id and c.consent_code = 'C1'
                and c.recorded_at <= coalesce(r.submitted_at, r.started_at)
              order by c.recorded_at desc limit 1) as lang
       from web.questionnaire_runs r
       left join research.visitors v on v.visitor_id = r.visitor_id`,
  );
}

/** When each results email (her download, C6) was queued. */
export async function listResultsEmailTimes(db: Db): Promise<string[]> {
  const rows = await all<{ created_at: string }>(
    db,
    `select created_at from web.email_outbox where template = 'results'`,
  );
  return rows.map((r) => r.created_at);
}

export interface WomanFactRow {
  price_group: PriceGroup;
  paid_reason: PaidReason | null;
  first_paywall_at: string | null;
  first_paid_at: string | null;
  first_matched_at: string | null;
  has_c3: boolean;
}

/** One row per visitor with a journey: her first paywall, payment and match. */
export function listWomanFacts(db: Db): Promise<WomanFactRow[]> {
  return all<WomanFactRow>(
    db,
    `select v.price_group, v.paid_reason,
            min(e.occurred_at) filter (where e.step = 'paywall_seen') as first_paywall_at,
            min(e.occurred_at) filter (where e.step = 'paid')         as first_paid_at,
            min(e.occurred_at) filter (where e.step = 'matched')      as first_matched_at,
            coalesce((select c.action = 'granted' from care.consent_records c
                       where c.visitor_id = v.visitor_id and c.consent_code = 'C3'
                       order by c.recorded_at desc limit 1), false) as has_c3
       from research.visitors v
       join research.journey_events e on e.visitor_id = v.visitor_id
      group by v.visitor_id`,
  );
}
