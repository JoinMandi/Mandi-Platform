/**
 * Data access — /admin/checks. The last rows of the three pilot tables, cut
 * down to what an admin needs to see the flow is writing: no answers, scores,
 * emails or visitor ids, and ids trimmed to 8 characters in SQL.
 *
 * research.journey_events is reachable by the service role only, so callers
 * pass a `withService` client.
 */
import type { Db } from "@/server/db/pool";
import { all } from "@/server/db/sql";
import type { ConsentCheckRow, JourneyCheckRow, RunCheckRow } from "@/lib/types/models";

export const CHECK_ROWS = 10;

export function latestConsents(db: Db): Promise<ConsentCheckRow[]> {
  return all<ConsentCheckRow>(
    db,
    `select left(id::text, 8)        as id,
            consent_code              as code,
            wording_version,
            language_code             as language,
            (visitor_id is not null)  as has_visitor,
            recorded_at               as at
       from care.consent_records
      order by recorded_at desc
      limit $1`,
    [CHECK_ROWS],
  );
}

export function latestRuns(db: Db): Promise<RunCheckRow[]> {
  return all<RunCheckRow>(
    db,
    `select left(id::text, 8)        as id,
            source,
            status,
            (visitor_id is not null)  as has_visitor,
            coalesce(submitted_at, started_at) as at
       from web.questionnaire_runs
      order by started_at desc
      limit $1`,
    [CHECK_ROWS],
  );
}

export function latestJourneyEvents(db: Db): Promise<JourneyCheckRow[]> {
  return all<JourneyCheckRow>(
    db,
    `select left(id::text, 8)        as id,
            step,
            from_step,
            price_group,
            occurred_at               as at
       from research.journey_events
      order by occurred_at desc, id desc
      limit $1`,
    [CHECK_ROWS],
  );
}
