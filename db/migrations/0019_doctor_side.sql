-- Up Migration
-- v4 Stage 7a: her doctor, before the appointment, and the doctor's side
-- (TP38, TP39, TP42, TP44b, TP45, TP46, TP47, TP48, TP51, TP53).
--
-- 1. Doctor profile fields: the first-appointment booking link (booking_url,
--    already there), the 15-minute booking link, whether the doctor uses
--    Teams. Any booking system is fine, https only. The address for
--    appointment emails is in its own table (web.doctor_contacts): published
--    profiles are readable by anyone, the address is not.
-- 2. care.intake_answers (TP46): "Before your consultation", one row per
--    woman. Her own rows, and her doctor through her doctor link. Editable
--    until her first appointment starts.
-- 3. care.appointments (TP42): first, follow-up or quick (15 minutes). In 7a
--    the team records them (source 'manual'); 'calendly' is for 7b.
-- 4. care.appointment_outcomes and care.treatment_plan_rows (TP51): the
--    doctor's outcome form. Treatment rows are kept for reminder timing only
--    and are service role only: never shown in an email or in Slack.
-- 5. care.sooner_requests (TP44b): "See your doctor sooner", the reason goes
--    onto her summary.
-- 6. care.doctor_links (TP48): one private link per woman per doctor. Only the
--    SHA-256 of the token is stored. Service role only.
--
-- The doctor is not a user. A doctor link request runs on the app role with
-- app.doctor_link set to the token's hash (src/server/db/withUser.ts,
-- withDoctorLink). care.doctor_link_member() turns that into her user id, but
-- only while the link is live: she is still matched to that doctor (her
-- latest `matched` step), her latest C3 is a grant and she has not cancelled.
-- Withdrawing C3 or a move to another doctor stops the link at once. Policies
-- below let the link read her intake answers, appointments, submitted
-- questionnaire runs, diary and "see sooner" reasons, and nothing else.

-- ── 1. Doctor profile fields ─────────────────────────────────────
alter table web.doctor_profiles add column booking_url_quick text;
alter table web.doctor_profiles add column uses_teams boolean not null default false;
-- Not valid: an older row may hold a link from before this rule; new values are checked.
alter table web.doctor_profiles add constraint doctor_profiles_booking_url_https
  check (booking_url is null or (booking_url ~ '^https://[^\s]{3,}$' and length(booking_url) <= 500)) not valid;
alter table web.doctor_profiles add constraint doctor_profiles_booking_url_quick_https
  check (booking_url_quick is null or (booking_url_quick ~ '^https://[^\s]{3,}$' and length(booking_url_quick) <= 500));
alter table web.doctor_profiles add constraint doctor_profiles_bio_length
  check (bio is null or length(bio) <= 1200) not valid;

create table web.doctor_contacts (
  doctor_id          uuid primary key references web.doctor_profiles(id) on delete cascade,
  appointment_email  text check (appointment_email is null
                       or appointment_email ~ '^[^\s@<>(),;:"]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  updated_at         timestamptz not null default now()
);

alter table web.doctor_contacts enable row level security;
create policy doctor_contacts_admin_all on web.doctor_contacts for all
  using (web.is_admin()) with check (web.is_admin());
create policy service_doctor_contacts_all on web.doctor_contacts for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.doctor_contacts from mandi_app;
grant select, insert, update, delete on web.doctor_contacts to mandi_app;
grant select, insert, update, delete on web.doctor_contacts to mandi_service;

-- ── 6. Doctor links (first: the policies below use them) ─────────
create table care.doctor_links (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references web.users(id) on delete cascade,
  visitor_id       uuid not null,
  doctor_id        uuid not null references web.doctor_profiles(id) on delete cascade,
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at       timestamptz not null default now(),
  -- Gate 2: when the doctor first opened her summary.
  first_opened_at  timestamptz,
  unique (user_id, doctor_id)
);

alter table care.doctor_links enable row level security;
create policy service_doctor_links_all on care.doctor_links for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.doctor_links from mandi_app;
grant select, insert, update, delete on care.doctor_links to mandi_service;

-- Is the link for this woman and doctor live right now?
create function care.doctor_link_live(p_user uuid, p_visitor uuid, p_doctor uuid)
returns boolean
language sql
stable
security definer
set search_path = care, web, research, pg_temp
as $$
  select coalesce(
    (select meta->>'doctor_id' = p_doctor::text
       from research.journey_events
      where visitor_id = p_visitor and step = 'matched'
      order by occurred_at desc, id desc limit 1), false)
  and coalesce(
    (select step <> 'cancelled'
       from research.journey_events
      where visitor_id = p_visitor
      order by occurred_at desc, id desc limit 1), false)
  and coalesce(
    (select action = 'granted'
       from care.consent_records
      where consent_code = 'C3' and (visitor_id = p_visitor or user_id = p_user)
      order by recorded_at desc, id desc limit 1), false);
$$;

-- The woman the request's doctor link is for, or null when there is no live link.
create function care.doctor_link_member()
returns uuid
language sql
stable
security definer
set search_path = care, web, research, pg_temp
as $$
  select l.user_id
    from care.doctor_links l
   where l.token_hash = nullif(current_setting('app.doctor_link', true), '')
     and care.doctor_link_live(l.user_id, l.visitor_id, l.doctor_id);
$$;

-- What the doctor's page needs about the link itself: never her name or email.
create function care.doctor_link_info()
returns table (
  link_id uuid, user_id uuid, doctor_id uuid, pilot_no integer,
  c3_at timestamptz, c3_language text, c4_at timestamptz, first_opened_at timestamptz
)
language sql
stable
security definer
set search_path = care, web, research, pg_temp
as $$
  select l.id, l.user_id, l.doctor_id, v.pilot_no,
         (select recorded_at from care.consent_records c
           where c.consent_code = 'C3' and c.action = 'granted'
             and (c.visitor_id = l.visitor_id or c.user_id = l.user_id)
           order by recorded_at desc, id desc limit 1),
         (select language_code from care.consent_records c
           where c.consent_code = 'C3' and c.action = 'granted'
             and (c.visitor_id = l.visitor_id or c.user_id = l.user_id)
           order by recorded_at desc, id desc limit 1),
         (select case when c.action = 'granted' then c.recorded_at end from care.consent_records c
           where c.consent_code = 'C4' and (c.visitor_id = l.visitor_id or c.user_id = l.user_id)
           order by recorded_at desc, id desc limit 1),
         l.first_opened_at
    from care.doctor_links l
    join research.visitors v on v.visitor_id = l.visitor_id
   where l.token_hash = nullif(current_setting('app.doctor_link', true), '')
     and care.doctor_link_live(l.user_id, l.visitor_id, l.doctor_id);
$$;

-- Gate 2: marks the first open. True only the first time.
create function care.doctor_link_opened()
returns boolean
language sql
volatile
security definer
set search_path = care, web, research, pg_temp
as $$
  with opened as (
    update care.doctor_links l set first_opened_at = now()
     where l.token_hash = nullif(current_setting('app.doctor_link', true), '')
       and l.first_opened_at is null
       and care.doctor_link_live(l.user_id, l.visitor_id, l.doctor_id)
    returning 1)
  select exists (select 1 from opened);
$$;

revoke all on function care.doctor_link_live(uuid, uuid, uuid) from public;
revoke all on function care.doctor_link_member() from public;
revoke all on function care.doctor_link_info() from public;
revoke all on function care.doctor_link_opened() from public;
grant execute on function care.doctor_link_live(uuid, uuid, uuid) to mandi_app, mandi_service;
grant execute on function care.doctor_link_member() to mandi_app, mandi_service;
grant execute on function care.doctor_link_info() to mandi_app, mandi_service;
grant execute on function care.doctor_link_opened() to mandi_app, mandi_service;

-- ── 3. Appointments ──────────────────────────────────────────────
create table care.appointments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references web.users(id) on delete cascade,
  visitor_id  uuid not null,
  doctor_id   uuid not null references web.doctor_profiles(id),
  kind        text not null check (kind in ('first','follow_up','quick')),
  starts_at   timestamptz not null,
  source      text not null check (source in ('manual','calendly','outcome')),
  status      text not null default 'booked'
                check (status in ('booked','attended','no_show','rescheduled','cancelled')),
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create index appointments_user_idx on care.appointments (user_id, starts_at);
create index appointments_upcoming_idx on care.appointments (starts_at) where status = 'booked';

alter table care.appointments enable row level security;
create policy appointments_select_own on care.appointments for select
  using (user_id = web.user_id() or web.is_admin());
create policy appointments_select_doctor_link on care.appointments for select
  using (user_id = care.doctor_link_member());
create policy service_appointments_all on care.appointments for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.appointments from mandi_app;
grant select on care.appointments to mandi_app;
grant select, insert, update, delete on care.appointments to mandi_service;

-- Has her first appointment started? Then "Before your consultation" is closed.
create function care.intake_locked(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = care, pg_temp
as $$
  select exists (
    select 1 from care.appointments
     where user_id = p_user and kind = 'first'
       and status in ('booked','attended','no_show')
       and starts_at <= now());
$$;
revoke all on function care.intake_locked(uuid) from public;
grant execute on function care.intake_locked(uuid) to mandi_app, mandi_service;

-- ── 2. Before your consultation ──────────────────────────────────
create table care.intake_answers (
  user_id     uuid primary key references web.users(id) on delete cascade,
  answers     jsonb not null check (jsonb_typeof(answers) = 'object' and length(answers::text) <= 20000),
  sent_at     timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger trg_intake_answers_updated before update on care.intake_answers
  for each row execute function web.set_updated_at();

alter table care.intake_answers enable row level security;
create policy intake_select_own on care.intake_answers for select
  using (user_id = web.user_id());
create policy intake_select_doctor_link on care.intake_answers for select
  using (user_id = care.doctor_link_member());
create policy intake_insert_own on care.intake_answers for insert
  with check (user_id = web.user_id() and not care.intake_locked(user_id));
create policy intake_update_own on care.intake_answers for update
  using (user_id = web.user_id())
  with check (user_id = web.user_id() and not care.intake_locked(user_id));
create policy service_intake_all on care.intake_answers for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.intake_answers from mandi_app;
grant select, insert, update on care.intake_answers to mandi_app;
grant select, insert, update, delete on care.intake_answers to mandi_service;

-- ── 4. Outcome form ──────────────────────────────────────────────
create table care.appointment_outcomes (
  appointment_id   uuid primary key references care.appointments(id) on delete cascade,
  attended         text not null check (attended in ('yes','no_show','rescheduled')),
  read_summary     text check (read_summary in ('before','during','no')),
  changed          text[] not null default '{}'
                     check (changed <@ array['treatment_started','dose_changed','tests_requested','referred','nothing']),
  referred_to      text check (referred_to in ('gynaecologist','psychiatrist_psychologist','other','none')),
  fee_rand         integer check (fee_rand between 0 and 20000),
  usefulness       smallint check (usefulness between 1 and 5),
  follow_up_id     uuid not null references care.appointments(id),
  sent_at          timestamptz not null default now()
);

alter table care.appointment_outcomes enable row level security;
create policy service_outcomes_all on care.appointment_outcomes for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.appointment_outcomes from mandi_app;
grant select, insert, update, delete on care.appointment_outcomes to mandi_service;

create table care.treatment_plan_rows (
  id              uuid primary key default gen_random_uuid(),
  appointment_id  uuid not null references care.appointments(id) on delete cascade,
  user_id         uuid not null references web.users(id) on delete cascade,
  treatment       text not null check (length(treatment) between 1 and 120),
  frequency       text not null check (frequency in ('daily','nightly','twice_week','every_3_4_days','other')),
  starts_on       date,
  created_at      timestamptz not null default now()
);

create index treatment_plan_rows_user_idx on care.treatment_plan_rows (user_id);

alter table care.treatment_plan_rows enable row level security;
create policy service_treatment_rows_all on care.treatment_plan_rows for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.treatment_plan_rows from mandi_app;
grant select, insert, update, delete on care.treatment_plan_rows to mandi_service;

-- ── 5. See your doctor sooner ────────────────────────────────────
create table care.sooner_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references web.users(id) on delete cascade,
  reason      text not null check (reason in ('bleeding','side_effect','new_symptom','treatment','other')),
  note        text check (note is null or length(note) between 1 and 500),
  created_at  timestamptz not null default now()
);

create index sooner_requests_user_idx on care.sooner_requests (user_id, created_at desc);

alter table care.sooner_requests enable row level security;
create policy sooner_select_own on care.sooner_requests for select
  using (user_id = web.user_id());
create policy sooner_select_doctor_link on care.sooner_requests for select
  using (user_id = care.doctor_link_member());
create policy sooner_insert_own on care.sooner_requests for insert
  with check (user_id = web.user_id());
create policy service_sooner_all on care.sooner_requests for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on care.sooner_requests from mandi_app;
grant select, insert on care.sooner_requests to mandi_app;
grant select, insert, update, delete on care.sooner_requests to mandi_service;

-- ── Her doctor link may read her submitted runs and her diary ────
create policy runs_select_doctor_link on web.questionnaire_runs for select
  using (status = 'submitted' and user_id = care.doctor_link_member());
create policy items_select_doctor_link on web.questionnaire_items for select
  using (exists (select 1 from web.questionnaire_runs r
                  where r.id = run_id and r.status = 'submitted'
                    and r.user_id = care.doctor_link_member()));
create policy diary_select_doctor_link on care.diary_entries for select
  using (user_id = care.doctor_link_member());

-- ── Alerts and emails ────────────────────────────────────────────
alter table web.pilot_alerts drop constraint pilot_alerts_text_sentence;
alter table web.pilot_alerts add constraint pilot_alerts_text_sentence check (
  text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
  or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
  or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
  or text ~ '^Needs a time\. P-[0-9]{4}\. Her doctor has no booking link: please set her appointment\.$'
  or text ~ '^Another doctor asked\. P-[0-9]{4}\. Her doctor is away: please match a covering doctor\.$'
);

alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset',
    'doctor-application-failed-alert',
    'data-request-alert',
    'new-appointment','intake-reminder'
  ));

-- Down Migration
delete from web.email_outbox where template in ('new-appointment','intake-reminder');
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

delete from web.pilot_alerts where text like 'Needs a time.%' or text like 'Another doctor asked.%';
alter table web.pilot_alerts drop constraint pilot_alerts_text_sentence;
alter table web.pilot_alerts add constraint pilot_alerts_text_sentence check (
  text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
  or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
  or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
);

drop policy if exists diary_select_doctor_link on care.diary_entries;
drop policy if exists items_select_doctor_link on web.questionnaire_items;
drop policy if exists runs_select_doctor_link on web.questionnaire_runs;

drop table if exists care.sooner_requests;
drop table if exists care.treatment_plan_rows;
drop table if exists care.appointment_outcomes;
drop table if exists care.intake_answers;
drop function if exists care.intake_locked(uuid);
drop table if exists care.appointments;

drop function if exists care.doctor_link_opened();
drop function if exists care.doctor_link_info();
drop function if exists care.doctor_link_member();
drop function if exists care.doctor_link_live(uuid, uuid, uuid);
drop table if exists care.doctor_links;

drop table if exists web.doctor_contacts;
alter table web.doctor_profiles drop constraint if exists doctor_profiles_bio_length;
alter table web.doctor_profiles drop constraint if exists doctor_profiles_booking_url_quick_https;
alter table web.doctor_profiles drop constraint if exists doctor_profiles_booking_url_https;
alter table web.doctor_profiles drop column if exists uses_teams;
alter table web.doctor_profiles drop column if exists booking_url_quick;
