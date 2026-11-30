-- Up Migration
-- v4 Stage 3b: the payment webhook inbox, and the failed-payment alert email.
--
-- payment_webhook_inbox: every signed event from a payment provider is stored
-- once, by (provider, event_id), before anything acts on it. A replay hits the
-- unique key and is dropped. Processing claims a row, writes the journey step
-- (paid / payment_failed) through recordJourneyStep, and marks it processed.
--
-- `summary` holds only what processing needs: the event's reference, status,
-- amount, plan and her pilot visitor id. Never the raw body: Paystack's body
-- carries her email and card details, and they are not kept here.
--
-- Service role only. The app role has no grant at all.

create table web.payment_webhook_inbox (
  id            bigserial primary key,
  provider      text not null check (provider in ('paystack','peach')),
  event_id      text not null check (length(event_id) between 1 and 200),
  event_type    text not null check (length(event_type) between 1 and 100),
  reference     text,
  summary       jsonb not null default '{}'::jsonb
                  check (jsonb_typeof(summary) = 'object'),
  received_at   timestamptz not null default now(),
  claimed_at    timestamptz,
  attempts      integer not null default 0,
  processed_at  timestamptz,
  result        text,
  unique (provider, event_id)
);

create index payment_webhook_inbox_received_idx
  on web.payment_webhook_inbox (received_at desc, id desc);
create index payment_webhook_inbox_pending_idx
  on web.payment_webhook_inbox (id) where processed_at is null;

alter table web.payment_webhook_inbox enable row level security;

create policy service_payment_inbox_all on web.payment_webhook_inbox for all
  using (web.user_role() = 'service') with check (web.user_role() = 'service');

grant select, insert, update, delete on web.payment_webhook_inbox to mandi_service;
grant usage, select on sequence web.payment_webhook_inbox_id_seq to mandi_service;

-- The alert to Busi when a payment fails.
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert'
  ));

-- Down Migration
delete from web.email_outbox where template = 'payment-failed-alert';
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you'
  ));
drop table if exists web.payment_webhook_inbox;
