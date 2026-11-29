-- Up Migration
-- v4 Stage 1: pseudonymous visitors (price group + first-touch source), the
-- journey event log, and the links that tie consent rows and questionnaire
-- runs back to a visitor.
--
-- Both research tables are reachable only by the service role. The app role
-- has no USAGE on the research schema (0004_rls.sql), so a member — or anyone
-- else on the app role — cannot read them at all.

create table research.visitors (
  visitor_id    uuid primary key,
  price_group   text not null check (price_group in ('A','B')),
  source        text not null check (source in ('kyknet','fb','rooirose','share','direct')),
  landing_path  text,
  landing_host  text,
  first_seen_at timestamptz not null default now()
);

create table research.journey_events (
  id           bigserial primary key,
  visitor_id   uuid not null references research.visitors(visitor_id) on delete cascade,
  from_step    text,
  step         text not null check (step in (
                 'joined','paywall_seen','declined','paid','payment_failed',
                 'matched','booked','attended','no_show',
                 'checkin_6week','checkin_4month','complete','cancelled')),
  price_group  text not null check (price_group in ('A','B')),
  meta         jsonb not null default '{}'::jsonb,
  occurred_at  timestamptz not null default now()
);

create index journey_events_visitor_idx
  on research.journey_events (visitor_id, occurred_at desc, id desc);
create index journey_events_step_idx
  on research.journey_events (step, occurred_at desc);

-- History is never rewritten. Deletion stays possible for erasure cascades.
create trigger journey_events_no_update
  before update on research.journey_events
  for each row execute function care.prevent_mutation();

alter table research.visitors       enable row level security;
alter table research.journey_events enable row level security;

create policy service_visitors_all on research.visitors for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
create policy service_journey_all on research.journey_events for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

grant select, insert, update, delete on research.visitors       to mandi_service;
grant select, insert, update, delete on research.journey_events to mandi_service;
grant usage, select on sequence research.journey_events_id_seq   to mandi_service;

-- Consent rows: which visitor gave it, and in which language she read it.
-- No FK, for the same reason as user_id: the legal record outlives the rest.
alter table care.consent_records add column visitor_id    uuid;
alter table care.consent_records add column language_code text;
create index consent_records_visitor_idx on care.consent_records (visitor_id, recorded_at desc);

-- Runs: the visitor and the first-touch source she arrived through.
alter table web.questionnaire_runs add column visitor_id uuid;
alter table web.questionnaire_runs add column source text
  check (source in ('kyknet','fb','rooirose','share','direct'));
create index questionnaire_runs_source_idx on web.questionnaire_runs (source);

-- Down Migration
drop index if exists web.questionnaire_runs_source_idx;
alter table web.questionnaire_runs drop column if exists source;
alter table web.questionnaire_runs drop column if exists visitor_id;

drop index if exists care.consent_records_visitor_idx;
alter table care.consent_records drop column if exists language_code;
alter table care.consent_records drop column if exists visitor_id;

drop table if exists research.journey_events;
drop table if exists research.visitors;
