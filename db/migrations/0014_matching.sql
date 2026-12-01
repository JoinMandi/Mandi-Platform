-- Up Migration
-- v4 Stage 6b: matching (TP66), "Meet your doctor" (TP37) and the
-- #pilot-alerts outbox (TP65, TP67).

-- ── Pilot IDs ─────────────────────────────────────────────────────
-- Each woman who pays gets the next pilot number, shown as P-0001. It is the
-- only thing about her that reaches Slack. Assigned by trigger when her first
-- `paid` event is written, so every paid woman has one whatever wrote it.
create sequence research.pilot_number_seq minvalue 1 maxvalue 9999 no cycle;

alter table research.visitors add column pilot_number integer
  check (pilot_number between 1 and 9999);
create unique index visitors_pilot_number_idx
  on research.visitors (pilot_number) where pilot_number is not null;

-- Anyone who already paid (staging test members), in the order they paid.
with first_paid as (
  select visitor_id, min(occurred_at) as at, min(id) as id
    from research.journey_events where step = 'paid'
   group by visitor_id
)
update research.visitors v
   set pilot_number = n.num
  from (select visitor_id, nextval('research.pilot_number_seq') as num
          from (select visitor_id from first_paid order by at, id) ordered) n
 where v.visitor_id = n.visitor_id;

create function research.assign_pilot_number()
returns trigger
language plpgsql
as $$
begin
  -- nextval runs only for a row that still has no number.
  update research.visitors
     set pilot_number = nextval('research.pilot_number_seq')
   where visitor_id = new.visitor_id and pilot_number is null;
  return new;
end;
$$;

create trigger journey_events_pilot_number
  after insert on research.journey_events
  for each row when (new.step = 'paid')
  execute function research.assign_pilot_number();

grant usage, select on sequence research.pilot_number_seq to mandi_service;

-- ── Doctors: what "Meet your doctor" needs ────────────────────────
-- Town (BASED on /admin/matching), two sentences in the doctor's own words,
-- and the first-consultation fee range in rand.
alter table web.doctor_profiles add column town text
  check (town is null or length(town) between 1 and 60);
alter table web.doctor_profiles add column intro text
  check (intro is null or length(intro) between 1 and 320);
alter table web.doctor_profiles add column fee_from_rand integer
  check (fee_from_rand is null or fee_from_rand between 1 and 99999);
alter table web.doctor_profiles add column fee_to_rand integer
  check (fee_to_rand is null or (fee_from_rand is not null and fee_to_rand between fee_from_rand and 99999));

-- ── #pilot-alerts outbox ──────────────────────────────────────────
-- A row is written once per woman per alert (idempotency_key), then posted
-- once through Make. The text is checked here as well as in
-- src/lib/domain/alerts.ts: only the three agreed sentences, with a pilot ID,
-- a price group, a language or what she chose. No name, email, phone, score,
-- symptom or answer can fit. Service role only.
create table web.alert_outbox (
  id               bigserial primary key,
  idempotency_key  text not null unique check (length(idempotency_key) between 1 and 200),
  kind             text not null check (kind in ('match-needed','payment-received','match-overdue')),
  text             text not null check (
    text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
    or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
    or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
  ),
  status           text not null default 'pending'
                     check (status in ('pending','sending','sent','failed')),
  attempts         integer not null default 0,
  last_error       text,
  created_at       timestamptz not null default now(),
  claimed_at       timestamptz,
  sent_at          timestamptz
);

create index alert_outbox_pending_idx on web.alert_outbox (id) where status = 'pending';

alter table web.alert_outbox enable row level security;
create policy service_alert_outbox_all on web.alert_outbox for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.alert_outbox from mandi_app;
grant select, insert, update, delete on web.alert_outbox to mandi_service;
grant usage, select on sequence web.alert_outbox_id_seq to mandi_service;

-- Down Migration
drop table if exists web.alert_outbox;

alter table web.doctor_profiles drop column if exists fee_to_rand;
alter table web.doctor_profiles drop column if exists fee_from_rand;
alter table web.doctor_profiles drop column if exists intro;
alter table web.doctor_profiles drop column if exists town;

drop trigger if exists journey_events_pilot_number on research.journey_events;
drop function if exists research.assign_pilot_number();
drop index if exists research.visitors_pilot_number_idx;
alter table research.visitors drop column if exists pilot_number;
drop sequence if exists research.pilot_number_seq;
