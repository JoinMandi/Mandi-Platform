-- Up Migration
-- v4 Stage 2b: the email outbox and the scheduled-job log.
--
-- email_outbox: a row is written in the same transaction as the change that
-- needs the email. The dispatcher (service role) claims it, sends it once and
-- marks it sent. There is no payload column on purpose: a template takes only
-- its language, so a score, symptom or medicine can never reach an email.
-- The address is cleared once the row is sent or has finally failed.
--
-- The app role may only INSERT a fresh pending row (an anonymous signup has to
-- queue its email). It cannot read, change or delete any row.

create table web.email_outbox (
  id                  bigserial primary key,
  idempotency_key     text not null unique,
  template            text not null check (template in ('ses-test','blanket-kept')),
  language_code       text not null default 'en' check (language_code in ('en','af','zu','xh')),
  to_address          text,
  status              text not null default 'pending'
                        check (status in ('pending','sending','sent','failed')),
  attempts            integer not null default 0,
  last_error          text,
  provider_message_id text,
  created_at          timestamptz not null default now(),
  claimed_at          timestamptz,
  sent_at             timestamptz,
  check (to_address is not null or status in ('sent','failed'))
);

create index email_outbox_pending_idx on web.email_outbox (id) where status = 'pending';
create index email_outbox_created_idx on web.email_outbox (created_at desc);

create table web.job_runs (
  id          bigserial primary key,
  job         text not null,
  result      text not null default 'running' check (result in ('running','ok','error')),
  detail      jsonb not null default '{}'::jsonb,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);

create index job_runs_started_idx on web.job_runs (started_at desc);

alter table web.email_outbox enable row level security;
alter table web.job_runs     enable row level security;

create policy email_outbox_insert_pending on web.email_outbox for insert
  with check (
    status = 'pending' and attempts = 0 and last_error is null
    and provider_message_id is null and claimed_at is null and sent_at is null
  );
create policy service_email_outbox_all on web.email_outbox for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
create policy service_job_runs_all on web.job_runs for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

grant insert on web.email_outbox to mandi_app;
grant usage on sequence web.email_outbox_id_seq to mandi_app;
grant select, insert, update, delete on web.email_outbox to mandi_service;
grant select, insert, update, delete on web.job_runs     to mandi_service;
grant usage, select on sequence web.email_outbox_id_seq  to mandi_service;
grant usage, select on sequence web.job_runs_id_seq      to mandi_service;

-- Down Migration
drop table if exists web.job_runs;
drop table if exists web.email_outbox;
