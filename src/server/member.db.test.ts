import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Stage 8a against the real local database (`npm run test:db`): the member
 * area's Server Actions with real RLS. Only her session (who is signed in)
 * and Next's redirect/revalidate are faked.
 *
 * Synthetic women only. Every row is keyed by the ids below and removed after.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;
const appUrl = process.env.TEST_APP_DATABASE_URL ?? "postgres://mandi_app:localdev@localhost:5433/mandi_test";

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string; role: "member" | "admin"; mfa: boolean } }));

vi.mock("@/server/auth", () => ({
  getSessionUser: async () => h.user,
  requireAdmin: async () => {
    if (h.user?.role !== "admin") throw new Error("Admin access required");
    return h.user;
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { sastDay, addDays } from "@/lib/domain/member-dates";
import { checkinChannels } from "@/lib/domain/member";
import {
  markLessonWatched,
  saveDiary,
  sendDataRequest,
  setMemberLanguage,
  withdrawConsent,
} from "@/server/actions/member";
import { fetchDataRequests, markDataRequestAnswered } from "@/server/actions/data-requests";
import { queueDataRequestAlerts } from "@/server/data-requests";
import { listMatchQueue } from "@/server/data/matching";
import { subscriptionForVisitor } from "@/server/data/member-subscriptions";
import { withService } from "@/server/db/withUser";
import { consentEvents, diaryScreen, findMember, requireMember } from "@/server/member";
import { processInboxEvent, receiveWebhook } from "@/server/payments";
import type { PaymentProvider } from "@/server/integrations/payment-provider";

const id = (n: number) => `8a8a8a8a-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** She paid, chose "See a doctor" and gave C3. */
const VA = id(1);
/** She paid and chose the diary. */
const VB = id(2);
const UA = id(11);
const UB = id(12);
const ADMIN = id(13);
const VERSION = id(21);
const RUN = id(22);
const VISITORS = [VA, VB];
const USERS = [UA, UB, ADMIN];

const signIn = (userId: string) => {
  h.user = { id: userId, email: `${userId.slice(-4)}@example.test`, role: "member", mfa: false };
};

async function cleanUp(owner: Client) {
  await owner.query(`delete from web.email_outbox where idempotency_key like 'data-request-25:%'
                      and idempotency_key in (select 'data-request-25:' || id from care.data_requests where user_id = any($1))`, [USERS]);
  await owner.query(`delete from care.data_requests where user_id = any($1)`, [USERS]);
  await owner.query(`delete from web.member_subscriptions where visitor_id = any($1) or customer_code in ('CUS_8a8a', 'CUS_8a8agone')`, [VISITORS]);
  await owner.query(`delete from web.payment_webhook_inbox where event_id like '8a-test:%'`);
  await owner.query("begin");
  await owner.query("set local session_replication_role = replica");
  await owner.query(`delete from care.consent_records where visitor_id = any($1) or user_id = any($2)`, [VISITORS, USERS]);
  await owner.query(`delete from web.questionnaire_runs where id = $1`, [RUN]);
  await owner.query("commit");
  await owner.query(`delete from web.questionnaire_versions where id = $1`, [VERSION]);
  await owner.query(`delete from research.visitors where visitor_id = any($1)`, [VISITORS]);
  await owner.query(`delete from web.users where id = any($1)`, [USERS]);
}

async function paidWoman(owner: Client, visitor: string, user: string, reason: "doctor" | "diary") {
  await owner.query(`insert into web.users (id, email, role, language_code) values ($1, $2, 'member', 'en')`, [
    user,
    `${user.slice(-4)}@example.test`,
  ]);
  await owner.query(
    `insert into research.visitors (visitor_id, price_group, source, user_id, paid_reason) values ($1, 'B', 'kyknet', $2, $3)`,
    [visitor, user, reason],
  );
  for (const [from, step, h] of [
    [null, "joined", 52],
    ["joined", "paywall_seen", 51],
    ["paywall_seen", "paid", 50],
  ] as const) {
    await owner.query(
      `insert into research.journey_events (visitor_id, from_step, step, price_group, occurred_at)
       values ($1, $2, $3, 'B', now() - make_interval(hours => $4))`,
      [visitor, from, step, h],
    );
  }
}

describe.skipIf(!ownerUrl)("Stage 8a against the database", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);

    await owner.query(`insert into web.users (id, email, role) values ($1, 'admin-8a@example.test', 'admin')`, [ADMIN]);
    await paidWoman(owner, VA, UA, "doctor");
    await paidWoman(owner, VB, UB, "diary");
    await owner.query(
      `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, visitor_id, language_code, channels, recorded_at)
       values ('C1', 'C1-test', 'x', null, $1, 'en', null, now() - interval '3 days'),
              ('C3', 'C3-test', 'x', $2, $1, 'en', null, now() - interval '2 days'),
              ('C5', 'C5-test', 'x', $2, $1, 'en', array['email'], now() - interval '2 days')`,
      [VA, UA],
    );
    // Her blanket: one submitted run. Her six are Q18, Q29, Q7, Q26, Q36, Q12.
    await owner.query(`insert into web.questionnaire_versions (id, version, definition, published_at) values ($1, '8a-test', '{}', now())`, [VERSION]);
    await owner.query(
      `insert into web.questionnaire_runs (id, user_id, version_id, status, submitted_at, visitor_id) values ($1, $2, $3, 'in_progress', null, $4)`,
      [RUN, UA, VERSION, VA],
    );
    const answers: Record<string, number> = { "18": 3, "29": 3, "7": 2, "26": 2, "36": 2, "12": 1, "6": 0, "10": 0 };
    for (const [k, v] of Object.entries(answers)) {
      await owner.query(`insert into web.questionnaire_items (run_id, question_key, answer) values ($1, $2, $3::jsonb)`, [RUN, k, JSON.stringify(v)]);
    }
    await owner.query(`update web.questionnaire_runs set status = 'submitted', submitted_at = now() - interval '2 days' where id = $1`, [RUN]);
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
    vi.unstubAllEnvs();
  });

  it("lets members in and sends anyone else to sign in", async () => {
    h.user = null;
    await expect(requireMember("/my-journey")).rejects.toThrow("redirect:/auth/login?next=%2Fmy-journey");
    signIn(UA);
    await expect(requireMember("/my-journey")).resolves.toMatchObject({ lang: "en", step: "paid" });
  });

  it("finds the member for Help without sending anyone away", async () => {
    h.user = null;
    await expect(findMember()).resolves.toBeNull();
    // Signed in, but no payment recorded: the public Help, not the shell.
    h.user = { id: ADMIN, email: "admin-8a@example.test", role: "admin", mfa: true };
    await expect(findMember()).resolves.toBeNull();
    signIn(UA);
    await expect(findMember()).resolves.toMatchObject({ lang: "en", step: "paid" });
  });

  it("asks mood, energy and sleep, then her six from her latest blanket", async () => {
    signIn(UA);
    const { items } = await diaryScreen(await requireMember("/my-journey/diary"), new Date());
    expect(items).toEqual(["mood", "energy", "sleep", "q18", "q29", "q7", "q26", "q36", "q12"]);
  });

  it("8a.3: saving twice the same day keeps one entry per item for the day, with the second answers", async () => {
    signIn(UA);
    const first = { mood: 1, energy: 0, sleep: 3, q18: 3, q29: 3, q7: 2, q26: 2, q36: 1, q12: 1 };
    expect(await saveDiary(first)).toEqual({ ok: true });
    expect(await saveDiary({ ...first, mood: 3, q18: 1 })).toEqual({ ok: true });
    const rows = await owner!.query<{ item: string; value: number }>(
      `select item, value from care.diary_entries where user_id = $1 and entry_date = $2::date`,
      [UA, sastDay(new Date())],
    );
    expect(rows.rowCount).toBe(9);
    const byItem = Object.fromEntries(rows.rows.map((r) => [r.item, r.value]));
    expect(byItem).toMatchObject({ mood: 3, q18: 1, energy: 0 });
    // A missing item, or an item that isn't hers today, saves nothing.
    expect(await saveDiary({ mood: 1 })).toEqual({ ok: false, error: "missing" });
  });

  it("8a.3: another member can't read, change or add to her diary (RLS)", async () => {
    const c = new Client({ connectionString: appUrl });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_id', $1, true), set_config('app.user_role', '', true)", [UB]);
      expect((await c.query(`select * from care.diary_entries where user_id = $1`, [UA])).rowCount).toBe(0);
      expect((await c.query(`update care.diary_entries set value = 0 where user_id = $1`, [UA])).rowCount).toBe(0);
      await expect(
        c.query(`insert into care.diary_entries (user_id, entry_date, item, value) values ($1, current_date, 'mood', 1)`, [UA]),
      ).rejects.toThrow(/row-level security/);
      await c.query("rollback");
      // Not even an admin reads it.
      await c.query("begin");
      await c.query("select set_config('app.user_id', $1, true), set_config('app.user_role', '', true)", [ADMIN]);
      expect((await c.query(`select * from care.diary_entries where user_id = $1`, [UA])).rowCount).toBe(0);
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
  });

  it("8a.4: withdrawing C3 writes a withdrawn row and takes her out of the matching queue", async () => {
    signIn(UA);
    const before = await withService((db) => listMatchQueue(db));
    expect(before.map((r) => r.visitor_id)).toContain(VA);

    expect(await withdrawConsent("C3")).toEqual({ ok: true });

    const rows = await owner!.query(
      `select action, user_id, visitor_id from care.consent_records where consent_code = 'C3' and visitor_id = $1 order by recorded_at`,
      [VA],
    );
    expect(rows.rows.map((r) => r.action)).toEqual(["granted", "withdrawn"]);
    expect(rows.rows[1]).toMatchObject({ user_id: UA, visitor_id: VA });
    const after = await withService((db) => listMatchQueue(db));
    expect(after.map((r) => r.visitor_id)).not.toContain(VA);
  });

  it("withdrawing C5 stops check-in contact; the voice recording can't be withdrawn", async () => {
    signIn(UA);
    const m = await requireMember("/my-journey/privacy");
    expect(checkinChannels(await consentEvents(m))).toEqual(["email"]);
    expect(await withdrawConsent("C5")).toEqual({ ok: true });
    expect(checkinChannels(await consentEvents(m))).toEqual([]);
    expect(await withdrawConsent("C4")).toEqual({ ok: false, error: "invalid" });
  });

  it("lists consents given before she had an account (by her visitor)", async () => {
    signIn(UA);
    const events = await consentEvents(await requireMember("/my-journey/privacy"));
    expect(events.some((e) => e.code === "C1" && e.action === "granted")).toBe(true);
  });

  it("8a.5: switching to Afrikaans saves it on her account", async () => {
    signIn(UA);
    expect(await setMemberLanguage("af")).toEqual({ ok: true });
    expect((await owner!.query(`select language_code from web.users where id = $1`, [UA])).rows[0].language_code).toBe("af");
    expect((await requireMember("/my-journey/me")).lang).toBe("af");
    expect(await setMemberLanguage("zu")).toEqual({ ok: false, error: "invalid" });
    await setMemberLanguage("en");
  });

  it("won't mark a lesson with no video done", async () => {
    signIn(UA);
    expect(await markLessonWatched("lesson-1")).toEqual({ ok: false, error: "invalid" });
  });

  it("logs a data request the day it arrives; only she sees it; the team is alerted once at 25 days", async () => {
    signIn(UA);
    const sent = await sendDataRequest({ kind: "correct", details: "  My age is wrong  " });
    expect(sent.ok).toBe(true);
    const row = await owner!.query(`select id, kind, details, received_on from care.data_requests where user_id = $1`, [UA]);
    expect(row.rows[0]).toMatchObject({ kind: "correct", details: "My age is wrong", received_on: sastDay(new Date()) });

    const c = new Client({ connectionString: appUrl });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_id', $1, true), set_config('app.user_role', '', true)", [UB]);
      expect((await c.query(`select * from care.data_requests where user_id = $1`, [UA])).rowCount).toBe(0);
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }

    const requestId = row.rows[0].id as string;
    expect(await queueDataRequestAlerts({ to: "officer@example.test" })).toEqual({ dataRequestAlerts: 0 });
    await owner!.query(`update care.data_requests set received_on = $2::date where id = $1`, [requestId, addDays(sastDay(new Date()), -25)]);
    expect(await queueDataRequestAlerts({ to: "officer@example.test" })).toEqual({ dataRequestAlerts: 1 });
    expect(await queueDataRequestAlerts({ to: "officer@example.test" })).toEqual({ dataRequestAlerts: 0 });
    const outbox = await owner!.query(`select template, to_address, params from web.email_outbox where idempotency_key = $1`, [
      `data-request-25:${requestId}`,
    ]);
    expect(outbox.rows).toEqual([
      { template: "data-request-alert", to_address: "officer@example.test", params: { answerBy: addDays(sastDay(new Date()), 5) } },
    ]);
  });

  it("F.7: /admin/data-requests shows her request with her email; Mark answered closes it and stops the 25-day alert", async () => {
    signIn(UB);
    expect((await sendDataRequest({ kind: "copy", details: null })).ok).toBe(true);
    const { rows } = await owner!.query(`select id from care.data_requests where user_id = $1`, [UB]);
    const requestId = rows[0].id as string;
    const today = sastDay(new Date());

    // A member can't list or close requests.
    await expect(fetchDataRequests()).rejects.toThrow(/Admin/);
    await expect(markDataRequestAnswered(requestId)).rejects.toThrow(/Admin/);

    h.user = { id: ADMIN, email: "admin-8a@example.test", role: "admin", mfa: true };
    const listed = (await fetchDataRequests()).find((r) => r.id === requestId);
    expect(listed).toEqual({
      id: requestId,
      kind: "copy",
      receivedOn: today,
      answerBy: addDays(today, 30),
      email: (await owner!.query(`select email from web.users where id = $1`, [UB])).rows[0].email,
      closedAt: null,
    });

    expect(await markDataRequestAnswered("not-an-id")).toEqual({ ok: false, error: "invalid" });
    expect(await markDataRequestAnswered(requestId)).toEqual({ ok: true });
    expect(await markDataRequestAnswered(requestId)).toEqual({ ok: false, error: "notOpen" });
    expect((await fetchDataRequests()).find((r) => r.id === requestId)?.closedAt).toBeTruthy();

    // 25 days on, a closed request is not alerted.
    await owner!.query(`update care.data_requests set received_on = $2::date where id = $1`, [requestId, addDays(today, -26)]);
    await queueDataRequestAlerts({ to: "officer@example.test" });
    const alert = await owner!.query(`select 1 from web.email_outbox where idempotency_key = $1`, [`data-request-25:${requestId}`]);
    expect(alert.rowCount).toBe(0);
  });

  it("8a.6: keeps her subscription code from the signed webhook, and the app role can't read it", async () => {
    const events = [
      { eventId: "8a-test:sub", eventType: "subscription.create", summary: { outcome: "ignore", reference: null, visitorId: null, amountCents: null, status: "active", plan: null, customerCode: "CUS_8a8a", subscriptionCode: "SUB_8a8atest", nextPaymentAt: "2027-01-14T08:00:00.000Z" } },
      { eventId: "8a-test:charge", eventType: "charge.success", summary: { outcome: "paid", reference: null, visitorId: VA, amountCents: 14900, status: "success", plan: null, customerCode: "CUS_8a8a" } },
    ];
    for (const e of events) {
      const provider = {
        name: "paystack",
        verifyWebhook: async () => true,
        parseWebhook: () => e,
      } as unknown as PaymentProvider;
      const receipt = await receiveWebhook("paystack", "{}", new Headers(), { provider });
      expect(receipt.status).toBe(200);
      await processInboxEvent((receipt as { inboxId: number }).inboxId, { provider, dispatch: async () => {} });
    }
    const sub = await withService((db) => subscriptionForVisitor(db, VA));
    expect(sub).toMatchObject({ customer_code: "CUS_8a8a", subscription_code: "SUB_8a8atest" });
    expect(Date.parse(sub!.next_payment_at!)).toBe(Date.parse("2027-01-14T08:00:00.000Z"));

    const c = new Client({ connectionString: appUrl });
    await c.connect();
    try {
      await expect(c.query(`select * from web.member_subscriptions`)).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });

  it("8a.7: a charge for a visitor that no longer exists logs no_visitor; a paid one also alerts the team", async () => {
    // GONE was never stored: as after an erasure or the staging reset.
    const GONE = id(99);
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const events = [
      { eventId: "8a-test:gone-paid", eventType: "charge.success", summary: { outcome: "paid", reference: "T8a8agone1", visitorId: GONE, amountCents: 14900, status: "success", plan: null, customerCode: "CUS_8a8agone" } },
      { eventId: "8a-test:gone-failed", eventType: "charge.failed", summary: { outcome: "failed", reference: "T8a8agone2", visitorId: GONE, amountCents: 14900, status: "failed", plan: null } },
    ];
    const ids: number[] = [];
    const dispatched: string[] = [];
    try {
      for (const e of events) {
        const provider = { name: "paystack", verifyWebhook: async () => true, parseWebhook: () => e } as unknown as PaymentProvider;
        const receipt = await receiveWebhook("paystack", "{}", new Headers(), { provider });
        const inboxId = (receipt as { inboxId: number }).inboxId;
        ids.push(inboxId);
        const deps = { provider, alertTo: "busi-8a@example.test", dispatch: async ({ key }: { key: string }) => void dispatched.push(key) };
        expect(await processInboxEvent(inboxId, deps)).toBe("no_visitor");
        expect(log).toHaveBeenCalledWith(`[payments] inbox ${inboxId} no_visitor`);
        // Processed once: the sweep won't pick it up again, and nothing is queued twice.
        expect(await processInboxEvent(inboxId, deps)).toBeNull();
      }
      const [paidId] = ids;
      // Only the paid charge alerts: the reference and the inbox id, nothing else.
      expect(dispatched).toEqual([`payment-no-visitor:paystack:${paidId}`]);
      const outbox = await owner!.query(
        `select idempotency_key, template, to_address, params from web.email_outbox where idempotency_key like any($1) order by id`,
        [[`payment-no-visitor:paystack:%`, `payment-failed:%T8a8agone%`]],
      );
      expect(outbox.rows).toEqual([
        {
          idempotency_key: `payment-no-visitor:paystack:${paidId}`,
          template: "payment-failed-alert",
          to_address: "busi-8a@example.test",
          params: { alertCase: "no_visitor", reference: "T8a8agone1", inboxId: String(paidId) },
        },
      ]);
      const left = await owner!.query(
        `select (select count(*)::int from research.journey_events where visitor_id = $1) as journey,
                (select count(*)::int from research.visitors where visitor_id = $1) as visitors,
                (select count(*)::int from web.member_subscriptions where customer_code = 'CUS_8a8agone') as subs,
                (select count(*)::int from web.payment_webhook_inbox where event_id like '8a-test:gone-%' and processed_at is null) as open`,
        [GONE],
      );
      expect(left.rows[0]).toEqual({ journey: 0, visitors: 0, subs: 0, open: 0 });
    } finally {
      log.mockRestore();
      await owner!.query(`delete from web.email_outbox where idempotency_key = any($1)`, [ids.map((i) => `payment-no-visitor:paystack:${i}`)]);
    }
  });

  it("8a.8: an inbox row that keeps failing is closed after five claims and alerts the team, not retried forever", async () => {
    const e = { eventId: "8a-test:stuck", eventType: "charge.success", summary: { outcome: "ignore", reference: "T8a8astuck", visitorId: null, amountCents: null, status: null, plan: null } };
    const provider = { name: "paystack", verifyWebhook: async () => true, parseWebhook: () => e } as unknown as PaymentProvider;
    const receipt = await receiveWebhook("paystack", "{}", new Headers(), { provider });
    const inboxId = (receipt as { inboxId: number }).inboxId;
    const key = `payment-gave-up:paystack:${inboxId}`;
    await owner!.query(`update web.payment_webhook_inbox set attempts = 5, result = 'error:TimeoutError' where id = $1`, [inboxId]);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const dispatched: string[] = [];
    try {
      const deps = { provider, alertTo: "busi-8a@example.test", dispatch: async ({ key: k }: { key: string }) => void dispatched.push(k) };
      expect(await processInboxEvent(inboxId, deps)).toBe("gave_up:error:TimeoutError");
      expect(err).toHaveBeenCalledWith(`[payments] inbox ${inboxId} gave_up:error:TimeoutError`);
      expect(await processInboxEvent(inboxId, deps)).toBeNull();
      expect(dispatched).toEqual([key]);

      const row = await owner!.query(`select processed_at, result from web.payment_webhook_inbox where id = $1`, [inboxId]);
      expect(row.rows[0].processed_at).not.toBeNull();
      expect(row.rows[0].result).toBe("gave_up:error:TimeoutError");
      const outbox = await owner!.query(`select template, to_address, params from web.email_outbox where idempotency_key = $1`, [key]);
      expect(outbox.rows).toEqual([
        {
          template: "payment-failed-alert",
          to_address: "busi-8a@example.test",
          params: { alertCase: "gave_up", reference: "T8a8astuck", inboxId: String(inboxId) },
        },
      ]);
    } finally {
      err.mockRestore();
      await owner!.query(`delete from web.email_outbox where idempotency_key = $1`, [key]);
    }
  });
});
