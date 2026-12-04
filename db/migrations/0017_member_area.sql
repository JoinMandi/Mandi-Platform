-- Up Migration
-- v4 Stage 8a, the member area (TP24–TP26, TP63, TP64b, TP72).
--
-- 1. care.diary_entries (TP25): one row per day per item. Mood, energy and
--    sleep every day, then her six symptoms (question ids, "q29"). A second
--    save on the same day updates that day's row. Her own rows only: no admin
--    read, no clinician read.
-- 2. web.lesson_progress (TP26): which Menopause 101 lessons she played to
--    the end. Her own rows only.
-- 3. care.data_requests (TP72): a POPIA request, logged the day it arrives.
--    No FK on user_id, like consent: the record of her request outlives her
--    account (a deletion request deletes the account it is about). The sweep
--    alerts the team once a request has been open 25 days (alerted_at).
-- 4. web.member_subscriptions (TP64b): her Paystack customer and subscription
--    codes, from the signed webhook, so the server can make her "manage my
--    subscription" link. Service role only. Never her email or card.
-- 5. The "data request open 25 days" alert email.

create table care.diary_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references web.users(id) on delete cascade,
  entry_date  date not null,
  item        text not null check (item in ('mood','energy','sleep') or item ~ '^q[0-9]{1,2}$'),
  value       smallint not null check (value between 0 and 3),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, entry_date, item)
);

create index diary_entries_user_date_idx on care.diary_entries (user_id, entry_date desc);

create trigger trg_diary_entries_updated before update on care.diary_entries
  for each row execute function web.set_updated_at();

alter table care.diary_entries enable row level security;

create policy diary_select_own on care.diary_entries for select
  using (user_id = web.user_id());
create policy diary_insert_own on care.diary_entries for insert
  with check (user_id = web.user_id());
create policy diary_update_own on care.diary_entries for update
  using (user_id = web.user_id()) with check (user_id = web.user_id());
create policy service_diary_all on care.diary_entries for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

revoke all on care.diary_entries from mandi_app;
grant select, insert, update on care.diary_entries to mandi_app;
grant select, insert, update, delete on care.diary_entries to mandi_service;

create table web.lesson_progress (
  user_id    uuid not null references web.users(id) on delete cascade,
  lesson_id  text not null check (lesson_id ~ '^[a-z0-9-]{1,40}$'),
  done_at    timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table web.lesson_progress enable row level security;

create policy lessons_select_own on web.lesson_progress for select
  using (user_id = web.user_id());
create policy lessons_insert_own on web.lesson_progress for insert
  with check (user_id = web.user_id());
create policy service_lessons_all on web.lesson_progress for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

revoke all on web.lesson_progress from mandi_app;
grant select, insert on web.lesson_progress to mandi_app;
grant select, insert, update, delete on web.lesson_progress to mandi_service;

create table care.data_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid,
  kind         text not null check (kind in ('copy','correct','delete','object')),
  details      text check (details is null or length(details) between 1 and 2000),
  received_at  timestamptz not null default now(),
  -- The day it arrived, in South Africa: the 30 days run from here.
  received_on  date not null default (now() at time zone 'Africa/Johannesburg')::date,
  closed_at    timestamptz,
  alerted_at   timestamptz,
  check (details is null or kind in ('correct','object'))
);

create index data_requests_open_idx on care.data_requests (received_on) where closed_at is null;
create index data_requests_user_idx on care.data_requests (user_id, received_at desc);

alter table care.data_requests enable row level security;

create policy data_requests_select_own on care.data_requests for select
  using (user_id = web.user_id() or web.is_admin());
create policy data_requests_insert_own on care.data_requests for insert
  with check (user_id = web.user_id() and closed_at is null and alerted_at is null);
create policy data_requests_admin_update on care.data_requests for update
  using (web.is_admin()) with check (web.is_admin());
create policy service_data_requests_all on care.data_requests for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

revoke all on care.data_requests from mandi_app;
grant select, insert, update on care.data_requests to mandi_app;
grant select, insert, update, delete on care.data_requests to mandi_service;

create table web.member_subscriptions (
  provider           text not null check (provider in ('paystack','peach')),
  customer_code      text not null check (customer_code ~ '^[A-Za-z0-9_]{1,64}$'),
  visitor_id         uuid,
  subscription_code  text check (subscription_code ~ '^SUB_[A-Za-z0-9]{1,60}$'),
  next_payment_at    timestamptz,
  updated_at         timestamptz not null default now(),
  primary key (provider, customer_code)
);

create index member_subscriptions_visitor_idx on web.member_subscriptions (visitor_id) where visitor_id is not null;

alter table web.member_subscriptions enable row level security;
create policy service_member_subscriptions_all on web.member_subscriptions for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.member_subscriptions from mandi_app;
grant select, insert, update, delete on web.member_subscriptions to mandi_service;

alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset',
    'doctor-application-failed-alert',
    'data-request-alert'
  ));

-- Down Migration
delete from web.email_outbox where template = 'data-request-alert';
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset',
    'doctor-application-failed-alert'
  ));

drop table if exists web.member_subscriptions;
drop table if exists care.data_requests;
drop table if exists web.lesson_progress;
drop table if exists care.diary_entries;
