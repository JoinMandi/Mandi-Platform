-- Up Migration
-- v4 Stage 7c: doctor onboarding in the doctor portal (/d/welcome/[token]).
--
-- Doctors are still not users. The team sends each doctor a private link;
-- she fills in five sections (about you, appointments, fees, before the
-- consultation, agreements), saved as she goes, editable until the team sets
-- her live.
--
-- 1. web.doctor_onboarding: one row per doctor, the answers that are not
--    already on her public profile (practice name, HPCSA number, hours, the
--    three fees, medical aid claims, the extra history questions she chose,
--    the four agreements with the time each was ticked, her note to the team)
--    and the onboarding status. Kept apart from web.doctor_profiles because
--    published profiles are readable by anyone; this row is not.
--    Bio, photo, town, languages, booking links and Teams still go on
--    web.doctor_profiles (7a's fields), so "Your doctor" shows them.
-- 2. web.doctor_onboarding_links: one live link per doctor. Only the SHA-256
--    of the token is stored. 30 days; a new link cancels the old one.
--    Service role only.
-- 3. A request on the onboarding link runs on the app role with
--    app.onboarding_link set to the token's hash (withOnboardingLink in
--    src/server/db/withUser.ts). web.onboarding_link_doctor() turns that into
--    the doctor's id, but only while the link is live: not cancelled, not
--    expired, and the doctor not yet live (published). The policies below let
--    the link read and update that one doctor's profile and onboarding row,
--    and nothing else. A trigger stops the link from changing `published`
--    or `intro` (the team's own switch and the team's own words).
-- 4. #pilot-alerts may carry "A doctor has submitted onboarding. Dr
--    [Surname]." (her surname only; src/lib/domain/alerts.ts).

-- ── 1. Onboarding answers ────────────────────────────────────────
create table web.doctor_onboarding (
  doctor_id            uuid primary key references web.doctor_profiles(id) on delete cascade,
  status               text not null default 'not_sent'
                         check (status in ('not_sent','sent','started','submitted')),
  practice_name        text check (practice_name is null or length(practice_name) between 1 and 120),
  hpcsa_number         text check (hpcsa_number is null or hpcsa_number ~ '^[A-Za-z0-9 /-]{2,20}$'),
  booking_mode         text check (booking_mode in ('mandi','own')),
  video_platform       text check (video_platform in ('teams','teams_help','other')),
  video_other          text check (video_other is null or length(video_other) between 1 and 60),
  hours                text[] not null default '{}'
                         check (hours <@ array['weekday_mornings','weekday_afternoons','weekday_evenings','saturdays']),
  fee_first            integer check (fee_first between 0 and 20000),
  fee_follow_up        integer check (fee_follow_up between 0 and 20000),
  fee_quick            integer check (fee_quick between 0 and 20000),
  claims_help          boolean,
  -- Ids from the content list in src/lib/domain/extra-questions.ts.
  extra_questions      text[] not null default '{}'
                         check (cardinality(extra_questions) <= 20
                                and array_to_string(extra_questions, ',') ~ '^[a-z_,]*$'),
  note                 text check (note is null or length(note) between 1 and 1000),
  agreed_recording_at  timestamptz,
  agreed_cover_at      timestamptz,
  agreed_training_at   timestamptz,
  agreed_notes_at      timestamptz,
  sections_done        text[] not null default '{}'
                         check (sections_done <@ array['about','appointments','fees','before','agreements']),
  sent_at              timestamptz,
  started_at           timestamptz,
  submitted_at         timestamptz,
  updated_at           timestamptz not null default now(),
  -- Submitted means all four agreements are ticked.
  constraint doctor_onboarding_submitted check (
    status <> 'submitted' or (
      submitted_at is not null
      and agreed_recording_at is not null and agreed_cover_at is not null
      and agreed_training_at is not null and agreed_notes_at is not null))
);

create trigger trg_doctor_onboarding_updated before update on web.doctor_onboarding
  for each row execute function web.set_updated_at();

-- ── 2. Onboarding links ──────────────────────────────────────────
create table web.doctor_onboarding_links (
  id            uuid primary key default gen_random_uuid(),
  doctor_id     uuid not null references web.doctor_profiles(id) on delete cascade,
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  cancelled_at  timestamptz,
  created_by    uuid,
  check (expires_at > created_at)
);

-- At most one link per doctor that has not been cancelled.
create unique index doctor_onboarding_links_one_open
  on web.doctor_onboarding_links (doctor_id) where cancelled_at is null;

alter table web.doctor_onboarding_links enable row level security;
create policy service_onboarding_links_all on web.doctor_onboarding_links for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.doctor_onboarding_links from mandi_app;
grant select, insert, update, delete on web.doctor_onboarding_links to mandi_service;

-- ── 3. The link's doctor ─────────────────────────────────────────
create function web.onboarding_link_doctor()
returns uuid
language sql
stable
security definer
set search_path = web, pg_temp
as $$
  select l.doctor_id
    from web.doctor_onboarding_links l
    join web.doctor_profiles p on p.id = l.doctor_id
   where l.token_hash = nullif(current_setting('app.onboarding_link', true), '')
     and l.cancelled_at is null
     and l.expires_at > now()
     and not p.published;
$$;
revoke all on function web.onboarding_link_doctor() from public;
grant execute on function web.onboarding_link_doctor() to mandi_app, mandi_service;

alter table web.doctor_onboarding enable row level security;
create policy doctor_onboarding_admin_all on web.doctor_onboarding for all
  using (web.is_admin()) with check (web.is_admin());
create policy service_doctor_onboarding_all on web.doctor_onboarding for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
create policy doctor_onboarding_select_link on web.doctor_onboarding for select
  using (doctor_id = web.onboarding_link_doctor());
create policy doctor_onboarding_update_link on web.doctor_onboarding for update
  using (doctor_id = web.onboarding_link_doctor())
  with check (doctor_id = web.onboarding_link_doctor() and status in ('started','submitted'));
revoke all on web.doctor_onboarding from mandi_app;
grant select, insert, update, delete on web.doctor_onboarding to mandi_app;
grant select, insert, update, delete on web.doctor_onboarding to mandi_service;

-- Sending a link reads the doctor before she is live (unpublished): the
-- service role may read any profile (until now it saw published ones only).
create policy service_doctor_profiles_select on web.doctor_profiles for select
  using (web.user_role() = 'service');
create policy doctor_select_onboarding_link on web.doctor_profiles for select
  using (id = web.onboarding_link_doctor());
create policy doctor_update_onboarding_link on web.doctor_profiles for update
  using (id = web.onboarding_link_doctor())
  with check (id = web.onboarding_link_doctor());

-- The link may change her own words and choices, never the team's switch.
create function web.doctor_profiles_link_guard() returns trigger
language plpgsql
as $$
begin
  if nullif(current_setting('app.onboarding_link', true), '') is not null
     and not web.is_admin() and web.user_role() is distinct from 'service'
     and (new.published is distinct from old.published
          or new.intro is distinct from old.intro
          or new.id is distinct from old.id) then
    raise exception 'onboarding link may not change this field' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_doctor_profiles_link_guard before update on web.doctor_profiles
  for each row execute function web.doctor_profiles_link_guard();

-- ── Email: the onboarding link ───────────────────────────────────
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset',
    'doctor-application-failed-alert',
    'data-request-alert',
    'new-appointment','intake-reminder',
    'doctor-onboarding'
  ));

-- ── Alert: a doctor submitted onboarding (her surname only) ──────
alter table web.pilot_alerts drop constraint pilot_alerts_text_sentence;
alter table web.pilot_alerts add constraint pilot_alerts_text_sentence check (
  text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
  or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
  or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
  or text ~ '^Needs a time\. P-[0-9]{4}\. Her doctor has no booking link: please set her appointment\.$'
  or text ~ '^Another doctor asked\. P-[0-9]{4}\. Her doctor is away: please match a covering doctor\.$'
  or text ~ '^A doctor has submitted onboarding\. Dr [A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F''-]{0,59}\.$'
);

-- Down Migration
delete from web.pilot_alerts where text like 'A doctor has submitted onboarding.%';
alter table web.pilot_alerts drop constraint pilot_alerts_text_sentence;
alter table web.pilot_alerts add constraint pilot_alerts_text_sentence check (
  text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
  or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
  or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
  or text ~ '^Needs a time\. P-[0-9]{4}\. Her doctor has no booking link: please set her appointment\.$'
  or text ~ '^Another doctor asked\. P-[0-9]{4}\. Her doctor is away: please match a covering doctor\.$'
);

delete from web.email_outbox where template = 'doctor-onboarding';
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

drop trigger if exists trg_doctor_profiles_link_guard on web.doctor_profiles;
drop function if exists web.doctor_profiles_link_guard();
drop policy if exists doctor_update_onboarding_link on web.doctor_profiles;
drop policy if exists doctor_select_onboarding_link on web.doctor_profiles;
drop policy if exists service_doctor_profiles_select on web.doctor_profiles;
drop table if exists web.doctor_onboarding;
drop function if exists web.onboarding_link_doctor();
drop table if exists web.doctor_onboarding_links;
