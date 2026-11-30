-- Up Migration
-- v4 Stage 5, joining: her visitor linked to her new account, what matters
-- most to her (paid_reason), the channels she agreed to on C5, and her
-- optional cellphone for WhatsApp.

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

-- Down Migration
drop table if exists web.member_contact;

alter table care.consent_records drop constraint if exists consent_records_channels_check;
alter table care.consent_records drop column if exists channels;

drop index if exists research.visitors_user_idx;
alter table research.visitors drop column if exists paid_reason_at;
alter table research.visitors drop column if exists paid_reason;
alter table research.visitors drop column if exists user_id;
