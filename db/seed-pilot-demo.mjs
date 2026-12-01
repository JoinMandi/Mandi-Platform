#!/usr/bin/env node
/**
 * Synthetic pilot data for screenshots of /admin/matching and /admin/funnel.
 * LOCAL DATABASES ONLY: no real women. Every visitor id starts with
 * "de000000-", every account email ends in @example.invalid, and
 * `--remove` takes it all out again (consent rows, an append-only ledger,
 * stay behind without anything to point to).
 *
 *   node --env-file=.env.local db/seed-pilot-demo.mjs
 *   node --env-file=.env.local db/seed-pilot-demo.mjs --remove
 */
import { Client } from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
  console.error("refused: local databases only (DATABASE_URL must point at localhost)");
  process.exit(1);
}

const PREFIX = "de000000";
const VERSION = "de000000-0000-4000-8000-00000000000f";
const DOCTORS = [
  ["de000000-d0c0-4000-8000-000000000001", "Dr Sample Botha", ["English", "Afrikaans"], "Paarl", "I have listened to women in midlife for many years. Come as you are.", 650, 850],
  ["de000000-d0c0-4000-8000-000000000002", "Dr Sample Dlamini", ["English", "isiZulu"], "Durban", "Every woman's story is her own. I am here to hear yours.", 600, null],
  ["de000000-d0c0-4000-8000-000000000003", "Dr Sample Naidoo", ["English"], null, null, null, null],
];

const client = new Client({ connectionString: url, ssl: false });
await client.connect();

async function remove() {
  await client.query(`delete from web.email_outbox where idempotency_key like $1`, [`meet-doctor:${PREFIX}%`]);
  await client.query(`delete from web.alert_outbox where idempotency_key like $1`, [`%:${PREFIX}%`]);
  await client.query(`delete from web.questionnaire_runs where version_id = $1`, [VERSION]);
  await client.query(`delete from research.visitors where visitor_id::text like $1`, [`${PREFIX}%`]);
  await client.query(`delete from web.users where email like '%@example.invalid'`);
  await client.query(`delete from web.doctor_profiles where id::text like $1`, [`${PREFIX}%`]);
}

if (process.argv.includes("--remove")) {
  await remove();
  console.log("demo pilot data removed");
  await client.end();
  process.exit(0);
}

await remove();

// A small deterministic random, so every run draws the same picture.
let seed = 20261201;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (pairs) => {
  let r = rand();
  for (const [value, weight] of pairs) if ((r -= weight) < 0) return value;
  return pairs[pairs.length - 1][0];
};
const hex = (n, width) => n.toString(16).padStart(width, "0");
const id = (kind, n) => `${PREFIX}-${kind}-4000-8000-${hex(n, 12)}`;
const HOUR = 3_600_000;

await client.query(
  `insert into web.questionnaire_versions (id, version, definition, published_at) values ($1,'v-demo','{}'::jsonb, now()) on conflict do nothing`,
  [VERSION],
);
for (const [did, name, languages, town, intro, from, to] of DOCTORS) {
  await client.query(
    `insert into web.doctor_profiles (id, name, languages, published, town, intro, fee_from_rand, fee_to_rand) values ($1,$2,$3,true,$4,$5,$6,$7)`,
    [did, name, languages, town, intro, from, to],
  );
}

const now = Date.now();
const DAYS = 42;
let n = 0;
let queued = 0;
for (let day = DAYS; day >= 0; day--) {
  const perDay = 14 + Math.floor(rand() * 10);
  for (let k = 0; k < perDay; k++) {
    n++;
    const at = new Date(now - day * 24 * HOUR - rand() * 20 * HOUR);
    if (at.getTime() > now) continue;
    const visitor = id("0a0a", n);
    const group = n % 2 === 0 ? "A" : "B";
    const source = pick([["kyknet", 0.45], ["fb", 0.25], ["rooirose", 0.1], ["share", 0.1], ["direct", 0.1]]);
    const lang = pick([["af", 0.6], ["en", 0.4]]);
    const completed = rand() < 0.82;
    await client.query(
      `insert into research.visitors (visitor_id, price_group, source, landing_host, first_seen_at) values ($1,$2,$3,'demo.invalid',$4)`,
      [visitor, group, source, at],
    );
    await client.query(
      `insert into care.consent_records (id, consent_code, action, wording_version, wording_hash, language_code, visitor_id, recorded_at)
       values (gen_random_uuid(),'C1','granted','demo','demo',$1,$2,$3)`,
      [lang, visitor, at],
    );
    const done = new Date(at.getTime() + 0.2 * HOUR);
    await client.query(
      `insert into web.questionnaire_runs (id, version_id, visitor_id, source, status, started_at, submitted_at) values ($1,$2,$3,$4,$5,$6,$7)`,
      [id("0b0b", n), VERSION, visitor, source, completed ? "submitted" : "in_progress", at, completed ? done : null],
    );
    if (!completed) continue;
    if (rand() < 0.3) {
      await client.query(
        `insert into care.consent_records (id, consent_code, action, wording_version, wording_hash, language_code, visitor_id, recorded_at)
         values (gen_random_uuid(),'C6','granted','demo','demo',$1,$2,$3)`,
        [lang, visitor, done],
      );
    }
    if (rand() > 0.55) continue;
    const ev = (step, when, meta = {}) =>
      client.query(`insert into research.journey_events (visitor_id, step, price_group, occurred_at, meta) values ($1,$2,$3,$4,$5)`, [
        visitor, step, group, when, meta,
      ]);
    await ev("joined", done);
    const seen = new Date(done.getTime() + 0.1 * HOUR);
    await ev("paywall_seen", seen);
    if (rand() > (group === "A" ? 0.14 : 0.12)) continue;
    const paidAt = new Date(seen.getTime() + rand() * 4 * 24 * HOUR);
    if (paidAt.getTime() > now) continue;
    await ev("paid", paidAt);
    const user = id("0c0c", n);
    const reason = pick([["doctor", 0.6], ["diary", 0.25], ["learn", 0.15]]);
    await client.query(`insert into web.users (id, email, role, language_code) values ($1,$2,'member',$3)`, [user, `demo-${n}@example.invalid`, lang]);
    await client.query(`update research.visitors set user_id = $2, paid_reason = $3, paid_reason_at = $4 where visitor_id = $1`, [
      visitor, user, reason, paidAt,
    ]);
    if (reason !== "doctor") continue;
    await client.query(
      `insert into care.consent_records (id, consent_code, action, wording_version, wording_hash, language_code, user_id, visitor_id, recorded_at)
       values (gen_random_uuid(),'C3','granted','demo','demo',$1,$2,$3,$4)`,
      [lang, user, visitor, new Date(paidAt.getTime() + 0.2 * HOUR)],
    );
    // Matched within about a day, except the most recent few, who wait in Matching.
    const matchAt = new Date(paidAt.getTime() + (8 + rand() * 50) * HOUR);
    if (matchAt.getTime() > now - 2 * HOUR || now - paidAt.getTime() < 40 * HOUR) {
      queued++;
      continue;
    }
    await ev("matched", matchAt, { doctor_id: DOCTORS[n % 3 === 0 ? 0 : 1][0] });
  }
}
// Four women waiting in Matching right now (two over 24 hours).
for (const [hoursAgo, group, lang] of [[30, "B", "af"], [27, "A", "af"], [16, "A", "en"], [3, "B", "en"]]) {
  n++;
  const visitor = id("0a0a", n);
  const user = id("0c0c", n);
  const paidAt = new Date(now - hoursAgo * HOUR);
  await client.query(`insert into web.users (id, email, role, language_code) values ($1,$2,'member',$3)`, [user, `demo-${n}@example.invalid`, lang]);
  await client.query(
    `insert into research.visitors (visitor_id, price_group, source, landing_host, first_seen_at, user_id, paid_reason, paid_reason_at)
     values ($1,$2,'kyknet','demo.invalid',$3,$4,'doctor',$5)`,
    [visitor, group, new Date(paidAt.getTime() - 2 * HOUR), user, paidAt],
  );
  for (const [step, back] of [["joined", 1], ["paywall_seen", 0.5], ["paid", 0]]) {
    await client.query(`insert into research.journey_events (visitor_id, step, price_group, occurred_at) values ($1,$2,$3,$4)`, [
      visitor, step, group, new Date(paidAt.getTime() - back * HOUR),
    ]);
  }
  await client.query(
    `insert into care.consent_records (id, consent_code, action, wording_version, wording_hash, language_code, user_id, visitor_id, recorded_at)
     values (gen_random_uuid(),'C3','granted','demo','demo',$1,$2,$3,$4)`,
    [lang, user, visitor, new Date(paidAt.getTime() + 0.2 * HOUR)],
  );
  queued++;
}

console.log(`demo pilot data: ${n} synthetic visitors, ${queued} waiting in Matching`);
await client.end();
