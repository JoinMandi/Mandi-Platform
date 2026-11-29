-- ════════════════════════════════════════════════════════════════════
-- JoinMandi seed: doctors and the questionnaire version
--
-- The doctors seed fills /admin/doctors on a fresh database. The events
-- and clinics seeds were removed with the old public pages (Stage 1b);
-- their tables stay until a separate decision.
--
-- IDEMPOTENT: hard-coded UUIDs per row + `on conflict ... do nothing`
-- on every insert. Safe to re-run. Re-running will NOT update rows that
-- already exist; edit a seeded doctor via /admin/doctors.
-- ════════════════════════════════════════════════════════════════════

-- ── Doctors ────────────────────────────────────────────────────────────

insert into web.doctor_profiles
  (id, name, practice, photo_url, bio, languages, booking_url, published)
values
  ('d3333333-3333-4333-8333-000000000001',
   'Dr Funeka Bango', 'Integrative Medicine', null,
   'Clinical advisor to JoinMandi. A warm, evidence-forward practitioner with a focus on hormonal health for African women.',
   ARRAY['English','isiXhosa'], null, true),
  ('d3333333-3333-4333-8333-000000000002',
   'Dr Sarah van Dyk', 'Gynaecology & Menopause', null,
   'HRT-trained GP practising in Stellenbosch. Body-identical HRT specialist with telehealth across South Africa.',
   ARRAY['English','Afrikaans'], null, true)
on conflict (id) do nothing;

-- ── Done ───────────────────────────────────────────────────────────────
-- After running this, verify:
--   select count(*) from web.doctor_profiles where published=true;  -- expect 2

-- ── Questionnaire version (for cross-device resume) ────────────────────
insert into web.questionnaire_versions (id, version, definition, published_at)
values ('00000000-0000-4000-8000-000000000001', 'v1', '{}'::jsonb, now())
on conflict (version) do nothing;
