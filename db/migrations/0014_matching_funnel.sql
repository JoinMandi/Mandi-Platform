-- Up Migration
-- v4 Stage 6b: matching (TP66), the weekly funnel and H1 (TP70, TP70b), and
-- the #pilot-alerts outbox (TP65, TP67).
--
-- 1. Pilot IDs. A woman gets a pilot number (shown as P-0142) the first time
--    her payment is recorded. It is the only handle the team uses for her in
--    Slack. Numbers come from a sequence and are never reused.
-- 2. Doctor fields the "Meet your doctor" email (TP37) needs: the town she is
--    based in, her two-sentence intro and her fee range.
-- 3. web.pilot_alerts: each alert is queued once, by key, beside the change
--    that needs it, then posted to Make. The text names a pilot ID, a price
--    group, a language or a joining choice: never a name, an email, a phone
--    number, a score, a symptom or an answer. Service role only.

create sequence research.pilot_no_seq minvalue 1 maxvalue 9999 no cycle;
alter table research.visitors add column pilot_no integer
  check (pilot_no between 1 and 9999);
create unique index visitors_pilot_no_idx on research.visitors (pilot_no) where pilot_no is not null;
grant usage, select on sequence research.pilot_no_seq to mandi_service;

-- Women who paid before this migration get their numbers in the order they paid.
with first_paid as (
  select visitor_id, min(occurred_at) as at
    from research.journey_events
   where step = 'paid'
   group by visitor_id
)
update research.visitors v
   set pilot_no = numbered.n
  from (select visitor_id, row_number() over (order by at, visitor_id) as n from first_paid) numbered
 where v.visitor_id = numbered.visitor_id;
select setval('research.pilot_no_seq', coalesce((select max(pilot_no) from research.visitors), 0) + 1, false);

alter table web.doctor_profiles add column town text
  check (town is null or length(town) between 1 and 80);
alter table web.doctor_profiles add column intro text
  check (intro is null or length(intro) between 1 and 320);
alter table web.doctor_profiles add column fee_from integer
  check (fee_from is null or fee_from between 1 and 99999);
alter table web.doctor_profiles add column fee_to integer
  check (fee_to is null or (fee_from is not null and fee_to between fee_from and 99999));

create table web.pilot_alerts (
  id               bigserial primary key,
  idempotency_key  text not null unique check (length(idempotency_key) between 1 and 200),
  text             text not null check (length(text) between 1 and 300),
  status           text not null default 'pending'
                     check (status in ('pending','sending','sent','failed')),
  attempts         integer not null default 0,
  last_error       text,
  created_at       timestamptz not null default now(),
  claimed_at       timestamptz,
  sent_at          timestamptz
);

create index pilot_alerts_pending_idx on web.pilot_alerts (id) where status = 'pending';

alter table web.pilot_alerts enable row level security;
create policy service_pilot_alerts_all on web.pilot_alerts for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.pilot_alerts from mandi_app;
grant select, insert, update, delete on web.pilot_alerts to mandi_service;
grant usage, select on sequence web.pilot_alerts_id_seq to mandi_service;

-- Down Migration
drop table if exists web.pilot_alerts;

alter table web.doctor_profiles drop column if exists fee_to;
alter table web.doctor_profiles drop column if exists fee_from;
alter table web.doctor_profiles drop column if exists intro;
alter table web.doctor_profiles drop column if exists town;

drop index if exists research.visitors_pilot_no_idx;
alter table research.visitors drop column if exists pilot_no;
drop sequence if exists research.pilot_no_seq;
