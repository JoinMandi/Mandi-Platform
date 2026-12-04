-- Up Migration
-- Launch fix: the resume token is a bearer secret, so the database keeps only
-- its SHA-256 hash (32 bytes), never the token. The app hashes the token she
-- sends and looks the run up by the hash (src/server/data/questionnaire-runs.ts).
--
-- The plain tokens in idempotency_key can't be turned into hashes we trust to
-- keep, so they go: every existing token stops working. Her answers are still
-- on her device, and she resumes from that copy as before.

alter table web.questionnaire_runs
  add column resume_token_hash bytea unique
    check (octet_length(resume_token_hash) = 32);

alter table web.questionnaire_runs drop column idempotency_key;

-- Down Migration
-- Restores the column, empty: the tokens are gone and can't be rebuilt from
-- their hashes. Runs started under the hash stop resuming too.
alter table web.questionnaire_runs add column idempotency_key text unique;
alter table web.questionnaire_runs drop column resume_token_hash;
