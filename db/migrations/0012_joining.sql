-- Up Migration
-- v4 Stage 5, joining: her visitor linked to her new account, what matters
-- most to her (paid_reason), the channels she agreed to on C5, her optional
-- cellphone for WhatsApp, and single-use password reset links.

-- The pseudonymous visitor and the account she created after paying. No FK
-- (research is service-role only): erasing her account sets it back to null
-- (deleteUserRow), so the research history stays pseudonymous.
alter table research.visitors add column user_id uuid;
alter table research.visitors add column paid_reason text
  check (paid_reason in ('doctor','diary','learn'));
alter table research.visitors add column paid_reason_at timestamptz;
create unique index visitors_user_idx on research.visitors (user_id) where user_id is not null;

-- C5 records how she may be contacted. Only C5 carries channels.
alter table care.consent_records add column channels text[];
alter table care.consent_records add constraint consent_records_channels_check
  check (
    channels is null
    or (consent_code = 'C5' and channels <@ array['email','whatsapp']::text[])
  );

-- Her cellphone, only if she gave one. Not health data, but personal: she
-- reads and changes her own row; staff read it to reach her on WhatsApp.
create table web.member_contact (
  user_id     uuid primary key references web.users(id) on delete cascade,
  phone       text check (phone ~ '^\+27[0-9]{9}$'),
  updated_at  timestamptz not null default now()
);

alter table web.member_contact enable row level security;

create policy member_contact_select_own on web.member_contact for select
  using (user_id = web.user_id() or web.is_admin());
create policy member_contact_insert_own on web.member_contact for insert
  with check (user_id = web.user_id());
create policy member_contact_update_own on web.member_contact for update
  using (user_id = web.user_id()) with check (user_id = web.user_id());
create policy service_member_contact_all on web.member_contact for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

grant select, insert, update on web.member_contact to mandi_app;
grant select, insert, update, delete on web.member_contact to mandi_service;

-- Forgot password: Mandi's own signed reset link works once. Its nonce is
-- written here when used; the link itself holds the rest (her sub, expiry).
-- Service role only: the app role never sees it.
create table web.password_reset_uses (
  nonce    text primary key check (nonce ~ '^[A-Za-z0-9_-]{16,64}$'),
  user_id  uuid not null references web.users(id) on delete cascade,
  used_at  timestamptz not null default now()
);

alter table web.password_reset_uses enable row level security;
create policy service_password_reset_uses_all on web.password_reset_uses for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');
revoke all on web.password_reset_uses from mandi_app;
grant select, insert, delete on web.password_reset_uses to mandi_service;

alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset'
  ));

-- Down Migration
delete from web.email_outbox where template = 'password-reset';
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert'
  ));
drop table if exists web.password_reset_uses;

drop table if exists web.member_contact;

alter table care.consent_records drop constraint if exists consent_records_channels_check;
alter table care.consent_records drop column if exists channels;

drop index if exists research.visitors_user_idx;
alter table research.visitors drop column if exists paid_reason_at;
alter table research.visitors drop column if exists paid_reason;
alter table research.visitors drop column if exists user_id;
