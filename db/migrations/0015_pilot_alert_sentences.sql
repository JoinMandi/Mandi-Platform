-- Up Migration
-- web.pilot_alerts.text may only be one of the three #pilot-alerts sentences
-- (src/lib/domain/alerts.ts), so nothing else can be queued for Slack: no
-- name, email, phone number, score, symptom or answer fits.
--
--   matchNeededText:     New member to match with a doctor. P-0142, R149 group, Afrikaans.
--   paymentReceivedText: Payment received. P-0142, R99 group. Chose: daily diary.
--   matchOverdueText:    Match overdue (48 h). P-0142. Please match today.

alter table web.pilot_alerts add constraint pilot_alerts_text_sentence check (
  text ~ '^New member to match with a doctor\. P-[0-9]{4}, R(99|149) group, (English|Afrikaans)\.$'
  or text ~ '^Payment received\. P-[0-9]{4}, R(99|149) group\. Chose: (daily diary|Menopause 101)\.$'
  or text ~ '^Match overdue \(48 h\)\. P-[0-9]{4}\. Please match today\.$'
);

-- Down Migration
alter table web.pilot_alerts drop constraint if exists pilot_alerts_text_sentence;
