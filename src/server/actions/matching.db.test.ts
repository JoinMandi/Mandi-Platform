import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Stage 6b against the real local database (`npm run test:db`): pilot IDs,
 * the matching queue, Match (matched + "Meet your doctor" once), the
 * match-overdue job, the #pilot-alerts outbox, and the funnel against a
 * direct count. Auth, revalidation, the mailer and Make are faked.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;
const appUrl = process.env.TEST_APP_DATABASE_URL ?? "postgres://mandi_app:localdev@localhost:5433/mandi_test";

const ADMIN = "6b6b6b6b-0000-4000-8000-0000000000ad";
const DOC_READY = "6b6b6b6b-d000-4000-8000-000000000001";
const DOC_BARE = "6b6b6b6b-d000-4000-8000-000000000002";
const VERSION = "6b6b6b6b-5555-4555-8555-000000000001";
// Matching: ready (paid 1 h ago), overdue (paid 49 h ago), no C3, diary, not paid.
const W = {
  ready: { v: "6b6b6b6b-1111-4111-8111-000000000001", u: "6b6b6b6b-2222-4222-8222-000000000001" },
  overdue: { v: "6b6b6b6b-1111-4111-8111-000000000002", u: "6b6b6b6b-2222-4222-8222-000000000002" },
  noC3: { v: "6b6b6b6b-1111-4111-8111-000000000003", u: "6b6b6b6b-2222-4222-8222-000000000003" },
  diary: { v: "6b6b6b6b-1111-4111-8111-000000000004", u: "6b6b6b6b-2222-4222-8222-000000000004" },
  unpaid: { v: "6b6b6b6b-1111-4111-8111-000000000005", u: "6b6b6b6b-2222-4222-8222-000000000005" },
};
const ALL = Object.values(W);
// Funnel: an isolated week far from any other test data (Mon 4 March 2030).
const FUNNEL_WEEK = "2030-03-04";
const FUNNEL_PREFIX = "6b6b6b6b-f";

vi.mock("@/server/auth", () => ({
  requireAdminAal2: async () => ({ id: ADMIN, email: null, role: "admin", mfa: true }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: async () => ({ claimed: 0, sent: 0, retry: 0, failed: 0 }),
}));

import { fetchFunnel } from "./funnel";
import { fetchMatching, matchMember } from "./matching";
import { dispatchAlerts, queueMatchNeeded, queuePaymentReceived } from "@/server/alerts";
import { queueOverdueMatches } from "@/server/matching";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function cleanUp(owner: Client) {
  const visitors = ALL.map((w) => w.v);
  await owner.query(`delete from web.alert_outbox where idempotency_key like any($1)`, [visitors.map((v) => `%${v}`)]);
  await owner.query(`delete from web.email_outbox where idempotency_key = any($1)`, [visitors.map((v) => `meet-doctor:${v}`)]);
  await owner.query(`delete from research.visitors where visitor_id::text like $1 || '%'`, ["6b6b6b6b-"]);
  await owner.query(`delete from web.questionnaire_runs where version_id = $1`, [VERSION]);
  await owner.query(`delete from web.users where id = any($1)`, [ALL.map((w) => w.u)]);
  await owner.query(`delete from web.doctor_profiles where id = any($1)`, [[DOC_READY, DOC_BARE]]);
  // Consent rows are an append-only ledger; they reference visitors without an FK and stay.
}

async function event(owner: Client, visitor: string, step: string, at: Date, group = "A") {
  await owner.query(
    `insert into research.journey_events (visitor_id, step, price_group, occurred_at) values ($1,$2,$3,$4)`,
    [visitor, step, group, at],
  );
}

async function consent(owner: Client, code: string, visitor: string, lang: string, at = new Date(), user: string | null = null) {
  await owner.query(
    `insert into care.consent_records (id, consent_code, action, wording_version, wording_hash, language_code, visitor_id, user_id, recorded_at)
     values (gen_random_uuid(), $1, 'granted', 'test', 'test', $2, $3, $4, $5)`,
    [code, lang, visitor, user, at],
  );
}

async function pilotOf(owner: Client, visitor: string): Promise<string | null> {
  const r = await owner.query<{ n: number | null }>(`select pilot_number as n from research.visitors where visitor_id = $1`, [visitor]);
  const n = r.rows[0]?.n;
  return n ? `P-${String(n).padStart(4, "0")}` : null;
}

describe.skipIf(!ownerUrl)("Stage 6b against the database", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);

    await owner.query(
      `insert into web.doctor_profiles (id, name, languages, published, town, intro, fee_from_rand, fee_to_rand) values
       ($1, 'Dr Test Ready', array['English','Afrikaans'], true, 'Stellenbosch', 'I listen first. Come as you are.', 650, 850),
       ($2, 'Dr Test Bare', array['English'], true, null, null, null, null)`,
      [DOC_READY, DOC_BARE],
    );
    for (const [name, w] of Object.entries(W)) {
      await owner.query(`insert into web.users (id, email, role) values ($1, $2, 'member')`, [w.u, `${name}@example.test`]);
      await owner.query(
        `insert into research.visitors (visitor_id, price_group, source, user_id, paid_reason) values ($1,$2,'direct',$3,$4)`,
        [w.v, name === "overdue" ? "B" : "A", w.u, name === "diary" ? "diary" : "doctor"],
      );
    }
    for (const [name, w] of Object.entries(W)) {
      const paidHoursAgo = name === "overdue" ? 49 : 1;
      await event(owner, w.v, "joined", hoursAgo(paidHoursAgo + 2));
      await event(owner, w.v, "paywall_seen", hoursAgo(paidHoursAgo + 1));
      if (name !== "unpaid") await event(owner, w.v, "paid", hoursAgo(paidHoursAgo), name === "overdue" ? "B" : "A");
      if (name !== "noC3") await consent(owner, "C3", w.v, name === "overdue" ? "af" : "en");
    }
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
    vi.unstubAllEnvs();
  });

  it("gives every paid woman a pilot number when she pays, and no one else", async () => {
    const paid = await Promise.all([W.ready, W.overdue, W.noC3, W.diary].map((w) => pilotOf(owner!, w.v)));
    expect(paid.every((p) => p && /^P-\d{4}$/.test(p))).toBe(true);
    expect(new Set(paid).size).toBe(4);
    expect(await pilotOf(owner!, W.unpaid.v)).toBeNull();
  });

  it("queues only women at paid who chose a doctor and gave C3, oldest first, pilot IDs only", async () => {
    const view = await fetchMatching();
    const ready = await pilotOf(owner!, W.ready.v);
    const overdue = await pilotOf(owner!, W.overdue.v);
    const ours = view.queue.filter((q) => q.pilotId === ready || q.pilotId === overdue);
    expect(ours.map((q) => q.pilotId)).toEqual([overdue, ready]);
    expect(ours[0]).toMatchObject({ language: "Afrikaans", group: "R149", province: "Not asked", overWarn: true });
    expect(ours[0].hoursWaiting).toBeGreaterThanOrEqual(48);
    expect(ours[1]).toMatchObject({ language: "English", group: "R99", overWarn: false });
    for (const name of ["noC3", "diary"] as const) {
      expect(view.queue.map((q) => q.pilotId)).not.toContain(await pilotOf(owner!, W[name].v));
    }
    // Nothing that names her: only these keys.
    expect(Object.keys(ours[0]).sort()).toEqual(["group", "hoursWaiting", "language", "overWarn", "paid", "pilotId", "province"]);
    expect(JSON.stringify(view)).not.toContain("@example.test");

    const bare = view.doctors.find((d) => d.id === DOC_BARE);
    const doc = view.doctors.find((d) => d.id === DOC_READY);
    expect(doc).toMatchObject({ languages: "Eng, Afr", based: "Stellenbosch", gaps: [], active: 0 });
    expect(bare?.gaps).toEqual(["town", "intro", "fee"]);
  });

  it("match-overdue queues one alert per woman past 48 hours, however often it runs", async () => {
    const first = await queueOverdueMatches();
    expect(first.overdueQueued).toBeGreaterThanOrEqual(1);
    const again = await queueOverdueMatches();
    expect(again.overdueQueued).toBe(0);
    const rows = await owner!.query(`select idempotency_key, text from web.alert_outbox where idempotency_key like 'match-overdue:6b6b6b6b-%'`);
    expect(rows.rows).toEqual([
      { idempotency_key: `match-overdue:${W.overdue.v}`, text: `Match overdue (48 h). ${await pilotOf(owner!, W.overdue.v)}. Please match today.` },
    ]);
  });

  it("a short MATCH_OVERDUE_MINUTES (staging check 6.4) catches her sooner, text still 48 h", async () => {
    const { withService } = await import("@/server/db/withUser");
    // She paid an hour ago: not overdue at 48 hours, overdue at 30 minutes.
    expect((await queueOverdueMatches(withService, 30)).overdueQueued).toBe(1);
    expect((await queueOverdueMatches(withService, 30)).overdueQueued).toBe(0);
    const row = await owner!.query(`select text from web.alert_outbox where idempotency_key = $1`, [`match-overdue:${W.ready.v}`]);
    expect(row.rows[0].text).toBe(`Match overdue (48 h). ${await pilotOf(owner!, W.ready.v)}. Please match today.`);
  });

  it("refuses a doctor whose profile the email can't use, and records nothing", async () => {
    const pilot = (await pilotOf(owner!, W.ready.v))!;
    expect(await matchMember(pilot, DOC_BARE)).toEqual({ ok: false, error: "doctorProfile" });
    const steps = await owner!.query(`select count(*)::int as n from research.journey_events where visitor_id = $1 and step = 'matched'`, [W.ready.v]);
    expect(steps.rows[0].n).toBe(0);
  });

  it("matches her: records matched with the doctor and queues Meet your doctor once", async () => {
    const pilot = (await pilotOf(owner!, W.ready.v))!;
    const result = await matchMember(pilot, DOC_READY);
    expect(result).toEqual({ ok: true, pilotId: pilot, doctorName: "Dr Test Ready", emailQueued: true });
    // A second click finds her matched and stops.
    expect(await matchMember(pilot, DOC_READY)).toEqual({ ok: false, error: "notInQueue" });

    const events = await owner!.query(
      `select step, meta from research.journey_events where visitor_id = $1 and step = 'matched'`,
      [W.ready.v],
    );
    expect(events.rows).toHaveLength(1);
    expect(events.rows[0].meta).toEqual({ doctor_id: DOC_READY, matched_by: ADMIN });

    const email = await owner!.query(
      `select template, language_code, to_address, params from web.email_outbox where idempotency_key = $1`,
      [`meet-doctor:${W.ready.v}`],
    );
    expect(email.rows).toHaveLength(1);
    expect(email.rows[0]).toMatchObject({ template: "meet-doctor", language_code: "en", to_address: "ready@example.test" });
    expect(email.rows[0].params).toMatchObject({ doctorName: "Ready", doctorFullName: "Test Ready", town: "Stellenbosch" });

    const view = await fetchMatching();
    expect(view.queue.map((q) => q.pilotId)).not.toContain(pilot);
    expect(view.doctors.find((d) => d.id === DOC_READY)?.active).toBe(1);
  });

  it("two Matches at once for the same woman write one matched and one email", async () => {
    const pilot = (await pilotOf(owner!, W.overdue.v))!;
    const results = await Promise.all([matchMember(pilot, DOC_READY), matchMember(pilot, DOC_READY)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const n = await owner!.query(`select count(*)::int as n from research.journey_events where visitor_id = $1 and step = 'matched'`, [W.overdue.v]);
    expect(n.rows[0].n).toBe(1);
    const e = await owner!.query(`select count(*)::int as n from web.email_outbox where idempotency_key = $1`, [`meet-doctor:${W.overdue.v}`]);
    expect(e.rows[0].n).toBe(1);
  });

  it("queues the joining alerts once per woman, with group and language or choice", async () => {
    const { withService } = await import("@/server/db/withUser");
    const ready = { visitor_id: W.ready.v, pilot_number: Number((await pilotOf(owner!, W.ready.v))!.slice(2)), price_group: "A" as const };
    const diary = { visitor_id: W.diary.v, pilot_number: Number((await pilotOf(owner!, W.diary.v))!.slice(2)), price_group: "A" as const };
    expect(await withService((db) => queueMatchNeeded(db, ready, "en"))).toBe(`match-needed:${W.ready.v}`);
    expect(await withService((db) => queueMatchNeeded(db, ready, "en"))).toBeNull();
    expect(await withService((db) => queuePaymentReceived(db, diary, "diary"))).toBe(`payment-received:${W.diary.v}`);
    const rows = await owner!.query(`select text from web.alert_outbox where idempotency_key = any($1) order by id`, [
      [`match-needed:${W.ready.v}`, `payment-received:${W.diary.v}`],
    ]);
    expect(rows.rows.map((r) => r.text)).toEqual([
      `New member to match with a doctor. P-${String(ready.pilot_number).padStart(4, "0")}, R99 group, English.`,
      `Payment received. P-${String(diary.pilot_number).padStart(4, "0")}, R99 group. Chose: daily diary.`,
    ]);
  });

  it("posts each queued alert once, only when switched on, with pilot IDs only", async () => {
    const posted: string[] = [];
    const alerts = { post: async (a: { text: string }) => (posted.push(a.text), { ok: true as const }) };
    expect(await dispatchAlerts({}, { alerts, enabled: false })).toMatchObject({ alertsOff: true, alertsPosted: 0 });
    expect(posted).toHaveLength(0);

    const result = await dispatchAlerts({}, { alerts, enabled: true });
    expect(result.alertsPosted).toBeGreaterThanOrEqual(4);
    for (const text of posted) {
      expect(text).toMatch(/P-\d{4}/);
      expect(text).not.toMatch(/@|example\.test|Test Ready|\+27/);
    }
    expect((await dispatchAlerts({}, { alerts, enabled: true })).alertsPosted).toBe(0);
    const sent = await owner!.query(`select count(*)::int as n from web.alert_outbox where idempotency_key like '%6b6b6b6b-%' and status = 'sent'`);
    expect(sent.rows[0].n).toBe(4);
  });

  it("refuses any other text for Slack, and keeps the outbox from the app role", async () => {
    await expect(
      owner!.query(`insert into web.alert_outbox (idempotency_key, kind, text) values ('x:1','match-needed','New member to match with a doctor. Thandi, hot flushes.')`),
    ).rejects.toThrow(/alert_outbox_text_check/);
    await expect(
      owner!.query(`insert into web.alert_outbox (idempotency_key, kind, text) values ('x:2','match-overdue','Match overdue (48 h). P-0001. Please match today. her@example.test')`),
    ).rejects.toThrow(/alert_outbox_text_check/);

    const app = new Client({ connectionString: appUrl });
    await app.connect();
    try {
      await expect(app.query(`select * from web.alert_outbox`)).rejects.toThrow(/permission denied/);
      await expect(
        app.query(`insert into web.alert_outbox (idempotency_key, kind, text) values ('x:3','match-overdue','Match overdue (48 h). P-0001. Please match today.')`),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await app.end();
    }
  });

  describe("the weekly funnel matches a direct count", () => {
    // Monday 4 March 2030, 10:00 SAST, plus a few hours per woman.
    const inWeek = (i: number) => new Date(Date.UTC(2030, 2, 4, 8 + i));
    const id = (kind: string, i: number) => `${FUNNEL_PREFIX}${kind}00-4000-8000-${String(i).padStart(12, "0")}`;

    beforeAll(async () => {
      if (!owner) return;
      await owner.query(
        `insert into web.questionnaire_versions (id, version, definition, published_at) values ($1,'v-6b-db','{}'::jsonb, now()) on conflict do nothing`,
        [VERSION],
      );
      // 7 women complete (6 kykNET in Afrikaans, 1 Meta), 1 only starts. 6 see the paywall in R99, 2 in R149; 5 pay in R99.
      for (let i = 0; i < 8; i++) {
        const v = id("a", i);
        await owner.query(`insert into research.visitors (visitor_id, price_group, source, first_seen_at) values ($1,$2,$3,$4)`, [
          v,
          i < 6 ? "A" : "B",
          i === 6 ? "fb" : "kyknet",
          inWeek(i),
        ]);
        await owner.query(
          `insert into web.questionnaire_runs (id, version_id, visitor_id, source, status, started_at, submitted_at) values ($1,$2,$3,$4,$5,$6,$7)`,
          [id("b", i), VERSION, v, i === 6 ? "fb" : "kyknet", i === 7 ? "in_progress" : "submitted", inWeek(i), i === 7 ? null : inWeek(i)],
        );
        await consent(owner, "C1", v, i === 6 ? "en" : "af", inWeek(i));
        await event(owner, v, "joined", inWeek(i), i < 6 ? "A" : "B");
        await event(owner, v, "paywall_seen", inWeek(i), i < 6 ? "A" : "B");
        if (i < 5) await event(owner, v, "paid", new Date(inWeek(i).getTime() + 60_000), "A");
      }
    });

    it("KPIs, sources, languages and H1 equal SQL counts, with fewer than 5 hidden", async () => {
      const view = await fetchFunnel(FUNNEL_WEEK, new Date("2030-03-08T12:00:00Z"));
      const direct = async (sql: string) => Number((await owner!.query(sql, [new Date("2030-03-03T22:00:00Z"), new Date("2030-03-10T22:00:00Z")])).rows[0].n);
      const started = await direct(`select count(distinct visitor_id) as n from web.questionnaire_runs where started_at >= $1 and started_at < $2`);
      const completed = await direct(`select count(distinct visitor_id) as n from web.questionnaire_runs where status = 'submitted' and submitted_at >= $1 and submitted_at < $2`);
      const saw = await direct(`select count(distinct visitor_id) as n from research.journey_events where step = 'paywall_seen' and occurred_at >= $1 and occurred_at < $2`);
      const paid = await direct(`select count(distinct visitor_id) as n from research.journey_events where step = 'paid' and occurred_at >= $1 and occurred_at < $2`);
      expect([started, completed, saw, paid]).toEqual([8, 7, 8, 5]);

      const kpi = Object.fromEntries(view.kpis.map((k) => [k.label, k.value]));
      expect(kpi).toEqual({
        Started: String(started),
        Completed: String(completed),
        "Downloaded (email)": "fewer than 5",
        "Saw paywall": String(saw),
        Paid: String(paid),
        "Matched in 48h": "fewer than 5",
      });
      expect(view.title).toBe("4 to 10 March");
      expect(view.bySource.find((b) => b.label === "kykNET 4 Jan")?.value).toBe("6");
      expect(view.bySource.find((b) => b.label === "Meta")?.value).toBe("fewer than 5");
      expect(view.byLanguage).toEqual([
        { label: "English", value: "fewer than 5", share: 0 },
        { label: "Afrikaans", value: "6", share: 1 },
      ]);
      expect(view.paywallByGroup.map((b) => b.value)).toEqual(["6", "fewer than 5"]);

      const h1 = view.h1.rows.filter((r) => r.week === "4 to 10 Mar");
      expect(h1).toEqual([
        { week: "4 to 10 Mar", group: "R99", saw: "6", paid: "5", h1: "83.3%", closed: false, window: "Open until 9 Apr" },
        { week: "4 to 10 Mar", group: "R149", saw: "fewer than 5", paid: "fewer than 5", h1: "fewer than 5", closed: false, window: "Open until 9 Apr" },
      ]);
    });
  });
});
