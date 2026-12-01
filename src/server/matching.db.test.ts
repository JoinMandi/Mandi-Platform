import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Alert, AlertResult, Alerts } from "@/server/integrations/alerts";

/**
 * Stage 6b against the real local database (`npm run test:db`): pilot
 * numbers, the matching queue, matching itself, the #pilot-alerts outbox and
 * the funnel facts. Only Make and the email sender are faked.
 *
 * Synthetic women only. Every row is keyed by the ids below and removed after.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;

vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: async () => ({ claimed: 0, sent: 0, retry: 0, failed: 0 }),
}));

import { pilotId } from "@/lib/domain/alerts";
import { assignPilotNo } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";
import { readFunnelFacts } from "@/server/funnel";
import { matchingScreen, matchMember } from "@/server/matching";
import { alertAfterJoiningStep, dispatchPilotAlerts, queueOverdueAlerts } from "@/server/pilot-alerts";

const id = (n: number) => `cdcdcdcd-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DOCTOR_OK = id(901);
const DOCTOR_BARE = id(902);
/** She paid 50 hours ago, chose a doctor and gave C3 in Afrikaans (R149). */
const W1 = id(1);
/** She paid 10 hours ago, chose a doctor and gave C3 in English (R99). */
const W2 = id(2);
/** She paid and chose the daily diary (R99). */
const W3 = id(3);
/** She paid and chose a doctor, but has not given C3. */
const W4 = id(4);
const WOMEN = [W1, W2, W3, W4];
const USER = (w: string) => w.replace("cdcdcdcd", "efefefef");

const NOW = new Date();
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

class FakeAlerts implements Alerts {
  posted: string[] = [];
  async post(alert: Alert): Promise<AlertResult> {
    this.posted.push(alert.text);
    return { ok: true };
  }
}

const admin = { id: id(990), email: "hermi@joinmandi.com" };

async function cleanUp(owner: Client) {
  await owner.query(`delete from web.pilot_alerts where idempotency_key like any($1)`, [WOMEN.map((w) => `%${w}`)]);
  await owner.query(`delete from web.email_outbox where idempotency_key like any($1)`, [WOMEN.map((w) => `%${w}`)]);
  // The consent ledger is append-only; in the test database only, its trigger is skipped to clean up.
  await owner.query("begin");
  await owner.query("set local session_replication_role = replica");
  await owner.query(`delete from care.consent_records where visitor_id = any($1)`, [WOMEN]);
  await owner.query("commit");
  await owner.query(`delete from research.visitors where visitor_id = any($1)`, [WOMEN]);
  await owner.query(`delete from web.users where id = any($1)`, [WOMEN.map(USER)]);
  await owner.query(`delete from web.doctor_profiles where id = any($1)`, [[DOCTOR_OK, DOCTOR_BARE]]);
}

async function paidWoman(
  owner: Client,
  w: string,
  o: { group: "A" | "B"; paidHoursAgo: number; reason: "doctor" | "diary" | "learn"; c3?: "en" | "af" },
) {
  await owner.query(`insert into web.users (id, email, role) values ($1, $2, 'member')`, [USER(w), `${w.slice(-4)}@example.test`]);
  await owner.query(
    `insert into research.visitors (visitor_id, price_group, source, first_seen_at, user_id, paid_reason)
     values ($1, $2, 'kyknet', $3, $4, $5)`,
    [w, o.group, hoursAgo(o.paidHoursAgo + 2), USER(w), o.reason],
  );
  const steps: [string | null, string, number][] = [
    [null, "joined", o.paidHoursAgo + 1],
    ["joined", "paywall_seen", o.paidHoursAgo + 0.5],
    ["paywall_seen", "paid", o.paidHoursAgo],
  ];
  for (const [from, step, h] of steps) {
    await owner.query(
      `insert into research.journey_events (visitor_id, from_step, step, price_group, occurred_at) values ($1,$2,$3,$4,$5)`,
      [w, from, step, o.group, hoursAgo(h)],
    );
  }
  if (o.c3) {
    await owner.query(
      `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code)
       values ('C3', 'C3-test', 'x', $1, $2, $3)`,
      [USER(w), w, o.c3],
    );
  }
  // What the payment webhook does on `paid`.
  await withService((db) => assignPilotNo(db, w));
}

describe.skipIf(!ownerUrl)("Stage 6b against the database", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;
  const pilot: Record<string, string> = {};

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);

    await owner.query(
      `insert into web.doctor_profiles (id, name, languages, published, town, intro, fee_from, fee_to)
       values ($1, 'Dr Sarah Testdoctor', array['English','Afrikaans'], true, 'Stellenbosch',
               'I have worked with women in midlife for twelve years. I listen first.', 650, 850),
              ($2, 'Dr Bare Profile', array['English'], true, null, null, null, null)`,
      [DOCTOR_OK, DOCTOR_BARE],
    );
    await paidWoman(owner, W1, { group: "B", paidHoursAgo: 50, reason: "doctor", c3: "af" });
    await paidWoman(owner, W2, { group: "A", paidHoursAgo: 10, reason: "doctor", c3: "en" });
    await paidWoman(owner, W3, { group: "A", paidHoursAgo: 5, reason: "diary" });
    await paidWoman(owner, W4, { group: "A", paidHoursAgo: 60, reason: "doctor" });

    const rows = await owner.query<{ visitor_id: string; pilot_no: number }>(
      `select visitor_id, pilot_no from research.visitors where visitor_id = any($1)`,
      [WOMEN],
    );
    for (const r of rows.rows) pilot[r.visitor_id] = pilotId(r.pilot_no);
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
    vi.unstubAllEnvs();
  });

  it("gives each woman one pilot number, the same every time", async () => {
    expect(Object.keys(pilot)).toHaveLength(4);
    expect(new Set(Object.values(pilot)).size).toBe(4);
    const again = await withService((db) => assignPilotNo(db, W1));
    expect(pilotId(again!)).toBe(pilot[W1]);
  });

  it("queues women at paid who chose a doctor and gave C3, oldest first", async () => {
    const screen = await matchingScreen({ now: NOW });
    const mine = screen.queue.filter((q) => [pilot[W1], pilot[W2], pilot[W3], pilot[W4]].includes(q.pilotId));
    expect(mine).toEqual([
      expect.objectContaining({ pilotId: pilot[W1], waitingHours: 50, language: "Afrikaans", group: "R149", province: null }),
      expect.objectContaining({ pilotId: pilot[W2], waitingHours: 10, language: "English", group: "R99", province: null }),
    ]);
    // Nothing that names her.
    expect(JSON.stringify(screen)).not.toMatch(/@example\.test|efefefef/);
    const ok = screen.doctors.find((d) => d.id === DOCTOR_OK)!;
    expect(ok).toMatchObject({ languages: "Eng, Afr", town: "Stellenbosch", active: 0, missing: [] });
    expect(screen.doctors.find((d) => d.id === DOCTOR_BARE)!.missing).toEqual(["town", "intro", "fee"]);
  });

  it("alerts #pilot-alerts once, in Busi's words, with no names", async () => {
    const alerts = new FakeAlerts();
    const deps = { enabled: true, alerts };
    expect(await alertAfterJoiningStep(W1, deps)).toBe(`match-needed:${W1}`);
    expect(await alertAfterJoiningStep(W1, deps)).toBeNull();
    expect(await alertAfterJoiningStep(W3, deps)).toBe(`payment-received:${W3}`);
    // A doctor without C3 yet: nothing until she gives it.
    expect(await alertAfterJoiningStep(W4, deps)).toBeNull();
    expect(alerts.posted).toEqual([
      `New member to match with a doctor. ${pilot[W1]}, R149 group, Afrikaans.`,
      `Payment received. ${pilot[W3]}, R99 group. Chose: daily diary.`,
    ]);
  });

  it("queues nothing while alerts are off", async () => {
    expect(await alertAfterJoiningStep(W2, { enabled: false, alerts: new FakeAlerts() })).toBeNull();
    expect(await queueOverdueAlerts({ enabled: false })).toEqual({ overdueQueued: 0 });
  });

  it("flags a match overdue at 48 hours, once per woman", async () => {
    const alerts = new FakeAlerts();
    const first = await queueOverdueAlerts({ enabled: true, now: NOW });
    expect(first.overdueQueued).toBeGreaterThanOrEqual(1);
    expect((await queueOverdueAlerts({ enabled: true, now: NOW })).overdueQueued).toBe(0);
    await dispatchPilotAlerts({ limit: 100 }, { enabled: true, alerts });
    expect(alerts.posted).toContain(`Match overdue (48 h). ${pilot[W1]}. Please match today.`);
    expect(alerts.posted.join("\n")).not.toContain(pilot[W2]);
    const stored = await owner!.query(`select status from web.pilot_alerts where idempotency_key = $1`, [`match-overdue:${W1}`]);
    expect(stored.rows).toEqual([{ status: "sent" }]);
  });

  it("a shorter MATCH_OVERDUE_MINUTES flags her sooner; the alert still says 48 h", async () => {
    // W2 paid 10 hours ago: not overdue at 48 hours, overdue at 60 minutes.
    expect((await queueOverdueAlerts({ enabled: true, now: NOW, overdueMinutes: 60 })).overdueQueued).toBeGreaterThanOrEqual(1);
    expect((await queueOverdueAlerts({ enabled: true, now: NOW, overdueMinutes: 60 })).overdueQueued).toBe(0);
    const stored = await owner!.query(`select text from web.pilot_alerts where idempotency_key = $1`, [`match-overdue:${W2}`]);
    expect(stored.rows).toEqual([{ text: `Match overdue (48 h). ${pilot[W2]}. Please match today.` }]);
  });

  it("refuses a doctor whose profile can't fill Meet your doctor", async () => {
    expect(await matchMember({ pilotId: pilot[W1], doctorId: DOCTOR_BARE, admin })).toEqual({ ok: false, error: "doctorIncomplete" });
  });

  it("matches her once: records matched and queues TP37, signed by Mandi", async () => {
    const result = await matchMember({ pilotId: pilot[W1], doctorId: DOCTOR_OK, admin });
    expect(result).toEqual({ ok: true, pilotId: pilot[W1], doctorName: "Dr Sarah Testdoctor" });
    expect(await matchMember({ pilotId: pilot[W1], doctorId: DOCTOR_OK, admin })).toEqual({ ok: false, error: "notWaiting" });

    const events = await owner!.query(
      `select step, meta from research.journey_events where visitor_id = $1 and step = 'matched'`,
      [W1],
    );
    expect(events.rows).toEqual([{ step: "matched", meta: { doctor_id: DOCTOR_OK, matched_by: admin.id } }]);

    const emails = await owner!.query(
      `select template, language_code, params from web.email_outbox where idempotency_key = $1`,
      [`meet-doctor:${W1}`],
    );
    expect(emails.rows).toHaveLength(1);
    expect(emails.rows[0]).toMatchObject({
      template: "meet-doctor",
      language_code: "en",
      params: expect.objectContaining({ doctorName: "Testdoctor", town: "Stellenbosch", feeFrom: "650", feeTo: "850" }),
    });
    expect(emails.rows[0].params).not.toHaveProperty("signedBy");

    const screen = await matchingScreen({ now: NOW });
    expect(screen.queue.map((q) => q.pilotId)).not.toContain(pilot[W1]);
    expect(screen.doctors.find((d) => d.id === DOCTOR_OK)!.active).toBe(1);
  });

  it("won't match someone who isn't waiting for a doctor", async () => {
    expect(await matchMember({ pilotId: pilot[W3], doctorId: DOCTOR_OK, admin })).toEqual({ ok: false, error: "notWaiting" });
    expect(await matchMember({ pilotId: pilot[W4], doctorId: DOCTOR_OK, admin })).toEqual({ ok: false, error: "notWaiting" });
    expect(await matchMember({ pilotId: "P-9998", doctorId: DOCTOR_OK, admin })).toEqual({ ok: false, error: "notFound" });
  });

  it("web.pilot_alerts takes only the three alert sentences (0015)", async () => {
    for (const text of [
      "y",
      "New member to match with a doctor. Thandi, R99 group, English.",
      "New member to match with a doctor. P-0142, R99 group, isiZulu.",
      "Payment received. P-0142, R99 group. Chose: see a doctor.",
      "Payment received. P-0142, R149 group. Chose: daily diary. Hot flushes.",
      "Match overdue (48 h). P-0142. Please match today. her@example.test",
      "Match overdue (24 h). P-0142. Please match today.",
    ]) {
      await expect(
        owner!.query("insert into web.pilot_alerts (idempotency_key, text) values ('check:0015', $1)", [text]),
      ).rejects.toThrow(/pilot_alerts_text_sentence/);
    }
    // The three real sentences go in (inside a transaction, rolled back).
    await owner!.query("begin");
    try {
      const good = [
        "New member to match with a doctor. P-0142, R149 group, Afrikaans.",
        "Payment received. P-0142, R99 group. Chose: Menopause 101.",
        "Match overdue (48 h). P-0142. Please match today.",
      ];
      for (let i = 0; i < good.length; i++) {
        await owner!.query("insert into web.pilot_alerts (idempotency_key, text) values ($1, $2)", [`check:0015:${i}`, good[i]]);
      }
    } finally {
      await owner!.query("rollback");
    }
  });

  it("keeps web.pilot_alerts away from the app role", async () => {
    const appUrl = process.env.TEST_APP_DATABASE_URL;
    if (!appUrl) return;
    const app = new Client({ connectionString: appUrl });
    await app.connect();
    try {
      await expect(app.query("select * from web.pilot_alerts")).rejects.toThrow(/permission denied/);
      await expect(app.query("insert into web.pilot_alerts (idempotency_key, text) values ('x','y')")).rejects.toThrow(/permission denied/);
    } finally {
      await app.end();
    }
  });

  it("reads the funnel facts: firsts per woman, C3 and the choice", async () => {
    const facts = await readFunnelFacts();
    const w1 = facts.women.filter((w) => w.firstMatchedAt !== null && w.group === "B" && w.hasC3 && w.paidReason === "doctor");
    expect(w1.length).toBeGreaterThanOrEqual(1);
    const matched = w1.find((w) => Math.abs(w.firstPaidAt!.getTime() - new Date(hoursAgo(50)).getTime()) < 1000)!;
    expect(matched.firstPaywallAt!.getTime()).toBeLessThan(matched.firstPaidAt!.getTime());
  });
});
