-- Up Migration
-- The "a doctor application failed" alert to Busi. The live alert goes straight
-- to the mailer (the outbox may be what failed); this lets the admin preview's
-- test send queue it like every other template.

alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset',
    'doctor-application-failed-alert'
  ));

-- Down Migration
delete from web.email_outbox where template = 'doctor-application-failed-alert';
alter table web.email_outbox drop constraint email_outbox_template_check;
alter table web.email_outbox add constraint email_outbox_template_check
  check (template in (
    'ses-test','blanket-kept',
    'results','welcome','meet-doctor','reminder-offer',
    'checkin-6week','checkin-4month','thank-you',
    'payment-failed-alert','password-reset'
  ));
