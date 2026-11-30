/**
 * Data access — /admin/checks. The last rows of the pilot tables, cut down to
 * what an admin needs to see the flow is writing: no answers, scores, emails
 * or visitor ids, and ids trimmed to 8 characters in SQL. The outbox shows
 * template, status and time only, never the address.
 *
 * research.journey_events is reachable by the service role only, so callers
 * pass a `withService` client.
 */
import type { Db } from "@/server/db/pool";
import { all } from "@/server/db/sql";
import type {
  ConsentCheckRow,
  JobRunCheckRow,
  JourneyCheckRow,
  OutboxCheckRow,
  PaymentInboxCheckRow,
  RunCheckRow,
} from "@/lib/types/models";

export const CHECK_ROWS = 10;

export function latestConsents(db: Db): Promise<ConsentCheckRow[]> {
  return all<ConsentCheckRow>(
    db,
    `select left(id::text, 8)        as id,
            consent_code              as code,
            wording_version,
            language_code             as language,
            (visitor_id is not null)  as has_visitor,
            (user_id is not null)     as has_user,
            channels,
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
            meta->>'reason'           as reason,
            occurred_at               as at
       from research.journey_events
      order by occurred_at desc, id desc
      limit $1`,
    [CHECK_ROWS],
  );
}

export function latestOutbox(db: Db): Promise<OutboxCheckRow[]> {
  return all<OutboxCheckRow>(
    db,
    `select template,
            status,
            coalesce(sent_at, claimed_at, created_at) as at
       from web.email_outbox
      order by created_at desc, id desc
      limit $1`,
    [CHECK_ROWS],
  );
}

export function latestJobRuns(db: Db): Promise<JobRunCheckRow[]> {
  return all<JobRunCheckRow>(
    db,
    `select job,
            result,
            started_at as at
       from web.job_runs
      order by started_at desc, id desc
      limit $1`,
    [CHECK_ROWS],
  );
}

/** The payment webhook inbox: provider, event type, processed or not, and time. */
export function latestPaymentInbox(db: Db): Promise<PaymentInboxCheckRow[]> {
  return all<PaymentInboxCheckRow>(
    db,
    `select provider,
            event_type                   as type,
            (processed_at is not null)   as processed,
            received_at                  as at
       from web.payment_webhook_inbox
      order by received_at desc, id desc
      limit $1`,
    [CHECK_ROWS],
  );
}
