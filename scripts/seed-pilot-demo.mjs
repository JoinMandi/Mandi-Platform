/**
 * Seeds synthetic pilot data for the Stage 6b screenshots (/admin/matching,
 * /admin/funnel). LOCAL DATABASES ONLY: refuses any host but localhost.
 * No real women: every row is generated, and every id starts with 5eed.
 *
 *   node --env-file=.env.local scripts/seed-pilot-demo.mjs [--now 2027-01-26T10:00:00+02:00]
 *
 * Dates are laid out around --now (default: Tuesday 26 January 2027, 10:00
 * SAST), so run the app with the same clock (scripts/fake-now.cjs) to see
 * the pilot weeks as they would look then. Running it again replaces the
 * previous demo rows.
 */
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "db"].includes(host)) {
  throw new Error(`refusing to seed demo data into ${host}: local databases only`);
}

const nowArg = process.argv.indexOf("--now");
const NOW = new Date(nowArg > 0 ? process.argv[nowArg + 1] : "2027-01-26T10:00:00+02:00");
const H = 3_600_000;
const D = 24 * H;

// A small seeded generator, so every run lays out the same women.
let seed = 20261214;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (pairs) => {
  let r = rand();
  for (const [value, weight] of pairs) if ((r -= weight) < 0) return value;
  return pairs[pairs.length - 1][0];
};
const hex = (n, width) => n.toString(16).padStart(width, "0");
const demoId = (kind, n) => `5eed${hex(kind, 4)}-0000-4000-8000-${hex(n, 12)}`;

const VERSION_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN_ID = "5eed0000-aaaa-4000-8000-000000000001";
const DOCTORS = [
  { id: demoId(9, 1), name: "Dr Lize Voorbeeld", languages: ["English", "Afrikaans"], town: "Stellenbosch", fee: [650, 850] },
  { id: demoId(9, 2), name: "Dr Thandi Sample", languages: ["English", "isiZulu"], town: "Durban", fee: [600, 600] },
  { id: demoId(9, 3), name: "Dr Mia Example", languages: ["English", "Afrikaans"], town: "Pretoria", fee: [700, 900] },
];

/** SAST Monday 00:00 of each pilot week, from the first kykNET broadcast. */
const WEEKS = [];
for (let t = new Date("2026-12-14T00:00:00+02:00").getTime(); t <= NOW.getTime(); t += 7 * D) WEEKS.push(t);

/** How each week's visitors arrived: kykNET is heavy in broadcast weeks. */
const BROADCAST = new Set(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
function sourceFor(weekStart) {
  const date = new Date(weekStart + 2 * H).toISOString().slice(0, 10);
  return BROADCAST.has(date)
    ? pick([["kyknet", 0.55], ["fb", 0.15], ["rooirose", 0.1], ["share", 0.08], ["direct", 0.12]])
    : pick([["kyknet", 0.15], ["fb", 0.35], ["rooirose", 0.15], ["share", 0.12], ["direct", 0.23]]);
}

const client = new pg.Client({ connectionString: url, ssl: process.env.DATABASE_SSL === "false" ? false : undefined });
await client.connect();
const q = (sql, params) => client.query(sql, params);

async function clear() {
  await q("begin");
  await q("set local session_replication_role = replica"); // consent rows are append-only
  await q(`delete from care.consent_records where visitor_id::text like '5eed%'`);
  await q(`delete from web.pilot_alerts where idempotency_key like '%5eed%'`);
  await q(`delete from web.email_outbox where idempotency_key like 'demo:%' or idempotency_key like 'meet-doctor:5eed%'`);
  await q(`delete from web.questionnaire_runs where id::text like '5eed%'`);
  await q(`delete from research.visitors where visitor_id::text like '5eed%'`);
  await q(`delete from web.users where id::text like '5eed%'`);
  await q(`delete from web.doctor_profiles where id::text like '5eed%'`);
  await q("commit");
}

async function event(visitor, from, step, group, at, meta = {}) {
  await q(
    `insert into research.journey_events (visitor_id, from_step, step, price_group, meta, occurred_at) values ($1,$2,$3,$4,$5,$6)`,
    [visitor, from, step, group, meta, new Date(at)],
  );
}

async function consent(code, visitor, user, lang, at) {
  await q(
    `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code, recorded_at)
     values ($1, $2, 'demo', $3, $4, $5, $6)`,
    [code, `${code}-demo`, user, visitor, lang, new Date(at)],
  );
}

await clear();
await q(`insert into web.questionnaire_versions (id, version, definition, published_at) values ($1,'v1','{}'::jsonb, now()) on conflict do nothing`, [VERSION_ID]);
await q(`insert into web.users (id, email, role) values ($1, 'hermi@example.test', 'admin')`, [ADMIN_ID]);
for (const d of DOCTORS) {
  await q(
    `insert into web.doctor_profiles (id, name, languages, published, town, intro, fee_from, fee_to)
     values ($1,$2,$3,true,$4,$5,$6,$7)`,
    [d.id, d.name, d.languages, d.town, "I have worked with women in midlife for many years. I listen first.", d.fee[0], d.fee[1]],
  );
}

let n = 0;
const paidWomen = [];
for (const weekStart of WEEKS) {
  const visitorsThisWeek = Math.round(170 + rand() * 60);
  for (let i = 0; i < visitorsThisWeek; i++) {
    const seenAt = weekStart + rand() * 7 * D;
    if (seenAt > NOW.getTime() - H) continue;
    n++;
    const visitor = demoId(1, n);
    const group = rand() < 0.5 ? "A" : "B";
    const lang = pick([["en", 0.55], ["af", 0.43], ["zu", 0.02]]);
    const source = sourceFor(weekStart);
    await q(
      `insert into research.visitors (visitor_id, price_group, source, landing_path, landing_host, first_seen_at)
       values ($1,$2,$3,$4,'localhost',$5)`,
      [visitor, group, source, source === "direct" ? "/" : `/${source}`, new Date(seenAt)],
    );
    await consent("C1", visitor, null, lang, seenAt + 60_000);

    const started = seenAt + 2 * 60_000;
    const completed = rand() < 0.84;
    const submittedAt = started + (8 + rand() * 20) * 60_000;
    await q(
      `insert into web.questionnaire_runs (id, version_id, status, visitor_id, source, started_at, submitted_at)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [demoId(2, n), VERSION_ID, completed ? "submitted" : "in_progress", visitor, source, new Date(started), completed ? new Date(submittedAt) : null],
    );
    if (!completed) continue;

    if (rand() < 0.3) {
      await q(
        `insert into web.email_outbox (idempotency_key, template, language_code, status, created_at, sent_at)
         values ($1,'results',$2,'sent',$3,$3)`,
        [`demo:results:${n}`, lang === "af" ? "af" : "en", new Date(submittedAt + 60_000)],
      );
    }
    if (rand() > 0.5) continue;

    // She saw the paywall.
    const paywallAt = submittedAt + 3 * 60_000;
    await event(visitor, null, "joined", group, paywallAt - 60_000);
    await event(visitor, "joined", "paywall_seen", group, paywallAt);
    const paysRate = group === "A" ? 0.2 : 0.16;
    if (rand() > paysRate) {
      if (rand() < 0.5) await event(visitor, "paywall_seen", "declined", group, paywallAt + 2 * 60_000);
      continue;
    }
    const paidAt = paywallAt + (rand() < 0.7 ? rand() * 2 * H : rand() * 20 * D);
    if (paidAt > NOW.getTime() - 2 * H) continue;
    paidWomen.push({ visitor, group, lang: lang === "af" ? "af" : "en", paidAt, n });
  }
}

// The women who paid, in the order they paid: pilot IDs, accounts, choices, C3, matches.
paidWomen.sort((a, b) => a.paidAt - b.paidAt);
const active = new Map(DOCTORS.map((d) => [d.id, 0]));
let pilotNo = 0;
for (const w of paidWomen) {
  pilotNo++;
  const user = demoId(3, w.n);
  await event(w.visitor, "paywall_seen", "paid", w.group, w.paidAt, { provider: "paystack", via: "webhook" });
  await q(`insert into web.users (id, email, role) values ($1, $2, 'member')`, [user, `member${w.n}@example.test`]);
  const reason = pick([["doctor", 0.62], ["diary", 0.24], ["learn", 0.14]]);
  await q(
    `update research.visitors set user_id = $2, paid_reason = $3, paid_reason_at = $4, pilot_no = $5 where visitor_id = $1`,
    [w.visitor, user, reason, new Date(w.paidAt + 5 * 60_000), pilotNo],
  );
  if (reason !== "doctor") continue;
  await consent("C3", w.visitor, user, w.lang, w.paidAt + 8 * 60_000);

  const hoursSincePaid = (NOW.getTime() - w.paidAt) / H;
  // Recent payments are still waiting: that is the matching queue.
  if (hoursSincePaid < 60 && rand() < 0.85) continue;
  const doctor = DOCTORS.filter((d) => d.languages.includes(w.lang === "af" ? "Afrikaans" : "English"))
    .sort((a, b) => active.get(a.id) - active.get(b.id))[0];
  const matchedAt = w.paidAt + (rand() < 0.93 ? 4 + rand() * 40 : 50 + rand() * 30) * H;
  if (matchedAt > NOW.getTime()) continue;
  await event(w.visitor, "paid", "matched", w.group, matchedAt, { doctor_id: doctor.id, matched_by: ADMIN_ID });
  active.set(doctor.id, active.get(doctor.id) + 1);
}

await q(`select setval('research.pilot_no_seq', $1, true)`, [Math.max(1, pilotNo)]);
await client.end();
console.log(`demo seeded around ${NOW.toISOString()}: ${n} visitors, ${paidWomen.length} paid`);
