-- Up Migration
-- v4 Stage 2c: the board's email templates, and their fields.
--
-- params holds the few named fields a template may take (her doctor's name and
-- town, dates and times, links, a fee range). Which keys a template takes, and
-- their formats, are checked in the domain layer (src/lib/domain/email-fields.ts)
-- before a row is queued and again before it is sent: no score, symptom,
-- answer or medicine fits. Like the address, params are cleared once the row
-- is sent or has finally failed, and a check keeps it that way.
--
-- The app role can still only INSERT a fresh pending row (now with params);
-- it cannot read, change or delete any row.

alter table web.email_outbox add column params jsonb;

alter table web.email_outbox
  add constraint email_outbox_params_object
    check (params is null or jsonb_typeof(params) = 'object'),
  add constraint email_outbox_params_cleared
    check (params is null or status not in ('sent','failed'));

alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you'
  ));

-- Down Migration
-- Rows for the new templates can't survive the old check. Nothing triggers
-- them before their own stages, so on staging these are dev@ test rows only.
delete from web.email_outbox where template not in ('ses-test','blanket-kept');
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in ('ses-test','blanket-kept'));
alter table web.email_outbox drop constraint if exists email_outbox_params_cleared;
alter table web.email_outbox drop constraint if exists email_outbox_params_object;
alter table web.email_outbox drop column if exists params;
