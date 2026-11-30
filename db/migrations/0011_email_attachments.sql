-- Up Migration
-- v4 Stage 4: the results PDF travels through the outbox as an attachment.
--
-- The PDF holds her blanket and doctor summary, so it is health data. It is
-- kept only while its email waits to be sent: a trigger deletes it the moment
-- the email is sent or finally fails, and deleting the outbox row (POPIA
-- erasure by address) deletes it too. The email body and params stay free of
-- health data as before.
--
-- The app role may only INSERT an attachment, and only for a pending, unsent
-- 'results' email (checked by a trigger, since the app role cannot read the
-- outbox). It cannot read, change or delete any attachment. The dispatcher
-- (service role) reads it when it sends.

create table web.email_attachments (
  idempotency_key text not null
                    references web.email_outbox(idempotency_key) on delete cascade,
  position        smallint not null default 0 check (position between 0 and 4),
  filename        text not null check (filename ~ '^[A-Za-z0-9._-]{1,80}$'),
  content_type    text not null check (content_type = 'application/pdf'),
  content         bytea not null check (octet_length(content) between 1 and 2097152),
  created_at      timestamptz not null default now(),
  primary key (idempotency_key, position)
);

-- Only a waiting results email takes an attachment.
create function web.email_attachment_guard() returns trigger
  language plpgsql security definer set search_path = pg_catalog, web as $$
begin
  if not exists (
    select 1 from web.email_outbox o
     where o.idempotency_key = new.idempotency_key
       and o.template = 'results'
       and o.status = 'pending'
       and o.attempts = 0
  ) then
    raise exception 'attachment refused: no waiting results email for this key'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger email_attachments_guard
  before insert on web.email_attachments
  for each row execute function web.email_attachment_guard();

-- Sent or finally failed: the PDF goes.
create function web.email_attachments_clear() returns trigger
  language plpgsql security definer set search_path = pg_catalog, web as $$
begin
  delete from web.email_attachments where idempotency_key = new.idempotency_key;
  return null;
end $$;

create trigger email_outbox_clear_attachments
  after update of status on web.email_outbox
  for each row when (new.status in ('sent','failed'))
  execute function web.email_attachments_clear();

revoke all on function web.email_attachment_guard() from public;
revoke all on function web.email_attachments_clear() from public;

alter table web.email_attachments enable row level security;

create policy email_attachments_insert on web.email_attachments for insert
  with check (true);
create policy service_email_attachments_all on web.email_attachments for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

grant insert on web.email_attachments to mandi_app;
grant select, insert, delete on web.email_attachments to mandi_service;

-- Down Migration
drop trigger if exists email_outbox_clear_attachments on web.email_outbox;
drop table if exists web.email_attachments;
drop function if exists web.email_attachments_clear();
drop function if exists web.email_attachment_guard();
