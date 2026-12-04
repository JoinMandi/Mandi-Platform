import { createHmac } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  latestConsents,
  latestJobRuns,
  latestJourneyEvents,
  latestOutbox,
  latestPaymentInbox,
  latestRuns,
} from "./admin-checks";
import { enqueueEmail } from "./email-outbox";
import { attachmentsFor, insertEmailAttachment } from "./email-attachments";
import { finishJobRun, startJobRun } from "./job-runs";
import {
  claimVisitorRuns,
  findRunByToken,
  insertRun,
  listRunItems,
  resumeTokenHash,
  submitRunByToken,
  upsertRunItem,
} from "./questionnaire-runs";
import { findMemberContact, saveMemberPhone } from "./member-contact";
import { listDoctorApplications } from "./exhibition-signups";
import { markResetLinkUsed } from "./password-resets";
import { deleteUserRow, findUserByEmail } from "./users";
import { findVisitorByUser, linkVisitorToUser, setPaidReason } from "./visitors";
import { writeConsent } from "@/server/consents";
import { dispatchEmails, emailContext } from "@/server/email";
import { PaystackProvider } from "@/server/integrations/paystack";
import {
  beginCheckout,
  handlePaymentReturn,
  paymentReturn,
  processInboxEvent,
  receiveWebhook,
} from "@/server/payments";

/**
 * Database authorisation tests. These run only when TEST_DATABASE_URL is set
 * (CI db job, or `npm run test:db` with .env.local). They assume the database
 * has been provisioned and migrated.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;
const appUrl =
  process.env.TEST_APP_DATABASE_URL ??
  "postgres://mandi_app:localdev@localhost:5433/mandi_test";
const serviceUrl =
  process.env.TEST_SERVICE_DATABASE_URL ??
  "postgres://mandi_service:localdev@localhost:5433/mandi_test";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const CLINICIAN = "44444444-4444-4444-8444-444444444444";
const SUPER = "55555555-5555-4555-8555-555555555555";
const VERSION = "66666666-6666-4666-8666-666666666666";
const RUN_A = "77777777-7777-4777-8777-777777777771";
const RUN_B = "77777777-7777-4777-8777-777777777772";
const RUN_SUBMITTED = "77777777-7777-4777-8777-777777777773";
const VISITOR_A = "88888888-8888-4888-8888-888888888881";

function client(url: string) {
  return new Client({ connectionString: url });
}

async function as(
  userId: string | null,
  role: string | null,
  fn: (c: Client) => Promise<void>,
) {
  const c = client(appUrl);
  await c.connect();
  try {
    await c.query("begin");
    await c.query(
      "select set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)",
      [userId ?? "", role ?? ""],
    );
    await fn(c);
  } finally {
    await c.query("rollback").catch(() => {});
    await c.end();
  }
}

async function count(c: Client, sql: string, params: unknown[] = []) {
  const result = await c.query<{ n: number }>(sql, params);
  return Number(result.rows[0].n);
}

describe.skipIf(!ownerUrl)("database authorisation", () => {
  const owner = ownerUrl ? client(ownerUrl) : null;

  beforeAll(async () => {
    if (!owner) return;
    await owner.connect();
    await owner.query(`
      truncate table
        research.journey_events,
        research.visitors,
        care.audit_events,
        care.consent_records,
        web.questionnaire_items,
        web.questionnaire_runs,
        web.questionnaire_versions,
        care.questionnaire_responses,
        care.symptom_logs,
        care.clinical_screenings,
        care.checkins,
        web.exhibition_signups,
        web.email_outbox,
        web.job_runs,
        web.payment_webhook_inbox,
        web.engagement_events,
        web.admin_audit_log,
        web.users
      restart identity cascade
    `);

    await owner.query(
      `insert into web.users (id, email, role) values
         ($1,'a@example.test','member'),
         ($2,'b@example.test','member'),
         ($3,'admin@example.test','admin'),
         ($4,'clinician@example.test','clinician'),
         ($5,'super@example.test','superadmin')`,
      [A, B, ADMIN, CLINICIAN, SUPER],
    );

    await owner.query(
      `insert into web.questionnaire_versions (id, version, definition, published_at)
       values ($1, 'v1', '{}'::jsonb, now())`,
      [VERSION],
    );

    await owner.query(
      `insert into web.questionnaire_runs (id, user_id, version_id, status, submitted_at) values
         ($1,$2,$4,'in_progress',null),
         ($3,$5,$4,'in_progress',null),
         ('${RUN_SUBMITTED}',$2,$4,'submitted',now())`,
      [RUN_A, A, RUN_B, VERSION, B],
    );

    await owner.query(
      `insert into web.questionnaire_items (run_id, question_key, answer) values
         ($1,'q1','"0"'::jsonb),
         ($2,'q1','"3"'::jsonb)`,
      [RUN_A, RUN_B],
    );

    await owner.query(
      `insert into care.consent_records (user_id, run_id, consent_code, wording_version, wording_hash)
       values ($1,$2,'C1','2026-11','hash')`,
      [A, RUN_A],
    );

    await owner.query(
      `insert into care.consent_records (user_id, consent_code, wording_version, wording_hash)
       values ($1,'C1','2026-11','hash')`,
      [B],
    );

    await owner.query(
      `insert into research.visitors (visitor_id, price_group, source) values ($1,'A','kyknet')`,
      [VISITOR_A],
    );
    await owner.query(
      `insert into research.journey_events (visitor_id, step, price_group) values ($1,'joined','A')`,
      [VISITOR_A],
    );

    await owner.query(
      `insert into care.audit_events (actor_id, action, entity, entity_id)
       values ($1,'run.submitted','questionnaire_run','${RUN_SUBMITTED}')`,
      [A],
    );
  });

  afterAll(async () => {
    await owner?.end().catch(() => {});
  });

  it("anonymous callers read no runs, items or consent", async () => {
    await as(null, null, async (c) => {
      expect(await count(c, "select count(*)::int as n from web.questionnaire_runs")).toBe(0);
      expect(await count(c, "select count(*)::int as n from web.questionnaire_items")).toBe(0);
      expect(await count(c, "select count(*)::int as n from care.consent_records")).toBe(0);
    });
  });

  it("a member reads only her own run and items", async () => {
    await as(A, "member", async (c) => {
      expect(await count(c, "select count(*)::int as n from web.questionnaire_runs")).toBe(2);
      expect(
        await count(c, "select count(*)::int as n from web.questionnaire_runs where id = $1", [RUN_B]),
      ).toBe(0);
      expect(await count(c, "select count(*)::int as n from web.questionnaire_items")).toBe(1);
    });
  });

  it("a member cannot write into another member's run", async () => {
    await as(A, "member", async (c) => {
      await expect(
        c.query(
          "insert into web.questionnaire_items (run_id, question_key, answer) values ($1,'q2','1'::jsonb)",
          [RUN_B],
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });
  });

  it("a member cannot claim another user_id on a run", async () => {
    await as(A, "member", async (c) => {
      await expect(
        c.query(
          "insert into web.questionnaire_runs (user_id, version_id) values ($1,$2)",
          [B, VERSION],
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });
  });

  it("a submitted run cannot be updated", async () => {
    await as(A, "member", async (c) => {
      const result = await c.query(
        "update web.questionnaire_runs set status = 'abandoned' where id = $1",
        [RUN_SUBMITTED],
      );
      expect(result.rowCount).toBe(0);
    });
  });

  it("consent and audit rows are append-only", async () => {
    await as(A, "member", async (c) => {
      const consent = await c.query("update care.consent_records set wording_version = 'x'");
      expect(consent.rowCount).toBe(0);
      const audit = await c.query("delete from care.audit_events");
      expect(audit.rowCount).toBe(0);
    });
  });

  it("a clinician sees no unmatched health data", async () => {
    await as(CLINICIAN, "clinician", async (c) => {
      expect(await count(c, "select count(*)::int as n from care.questionnaire_responses")).toBe(0);
      expect(await count(c, "select count(*)::int as n from web.questionnaire_runs")).toBe(0);
    });
  });

  it("an admin reads health rows but not the audit ledger", async () => {
    await as(ADMIN, "admin", async (c) => {
      expect(await count(c, "select count(*)::int as n from web.questionnaire_runs")).toBe(3);
      expect(await count(c, "select count(*)::int as n from care.consent_records")).toBe(2);
      expect(await count(c, "select count(*)::int as n from care.audit_events")).toBe(0);
    });
  });

  it("lists doctor applications newest first for an admin, and none for a member", async () => {
    const apps = [
      { name: "Dr Older Sample", at: "2026-12-01T08:00:00Z", languages: ["English"] },
      { name: "Dr Newer Sample", at: "2026-12-03T08:00:00Z", languages: ["isiZulu", "English"] },
    ];
    for (const a of apps) {
      await owner!.query(
        `insert into web.exhibition_signups (email, answers, consent, marketing_opt_in, source, created_at)
         values ($1, $2, true, false, 'doctor-application', $3)`,
        [
          `${a.name.split(" ")[1].toLowerCase()}@example.test`,
          { kind: "doctor-application", name: a.name, hpcsa: "MP 0123456", training: "BMS course", languages: a.languages },
          a.at,
        ],
      );
    }
    await owner!.query(
      `insert into web.exhibition_signups (email, consent, marketing_opt_in, source) values ('fest@example.test', true, false, 'exhibition')`,
    );
    try {
      await as(ADMIN, "admin", async (c) => {
        const rows = await listDoctorApplications(c);
        expect(rows.map((r) => r.name)).toEqual(["Dr Newer Sample", "Dr Older Sample"]);
        expect(rows[0]).toMatchObject({ hpcsa: "MP 0123456", training: "BMS course", languages: ["isiZulu", "English"] });
        expect(rows[0]).not.toHaveProperty("email");
      });
      await as(A, "member", async (c) => {
        expect(await listDoctorApplications(c)).toEqual([]);
      });
    } finally {
      await owner!.query("delete from web.exhibition_signups where email like '%@example.test'");
    }
  });

  it("a superadmin reads the audit ledger", async () => {
    await as(SUPER, "superadmin", async (c) => {
      expect(await count(c, "select count(*)::int as n from care.audit_events")).toBe(1);
    });
  });

  it("a member reads only her own consent rows", async () => {
    await as(A, "member", async (c) => {
      expect(await count(c, "select count(*)::int as n from care.consent_records")).toBe(1);
      expect(
        await count(c, "select count(*)::int as n from care.consent_records where user_id = $1", [B]),
      ).toBe(0);
    });
    await as(B, "member", async (c) => {
      expect(
        await count(c, "select count(*)::int as n from care.consent_records where user_id = $1", [A]),
      ).toBe(0);
    });
  });

  it("a member cannot write a consent row for someone else", async () => {
    await as(A, "member", async (c) => {
      await expect(
        c.query(
          `insert into care.consent_records (user_id, consent_code, wording_version, wording_hash)
           values ($1,'C1','v','h')`,
          [B],
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });
  });

  it("an anonymous visitor can append her C1 but not read it back", async () => {
    await as(null, null, async (c) => {
      await c.query(
        `insert into care.consent_records (consent_code, wording_version, wording_hash, visitor_id)
         values ('C1','v','h',$1)`,
        [VISITOR_A],
      );
      expect(await count(c, "select count(*)::int as n from care.consent_records")).toBe(0);
    });
  });

  it.each([
    ["a member", A, "member"],
    ["an anonymous caller", null, null],
    ["an admin", ADMIN, "admin"],
    ["a superadmin", SUPER, "superadmin"],
  ])("%s cannot read journey events or visitors", async (_label, id, role) => {
    for (const table of ["research.journey_events", "research.visitors"]) {
      await as(id, role, async (c) => {
        await expect(c.query(`select count(*) from ${table}`)).rejects.toThrow(
          /permission denied/,
        );
      });
    }
  });

  it("the app role cannot write journey events, even claiming to be service", async () => {
    await as(null, "service", async (c) => {
      await expect(
        c.query(
          "insert into research.journey_events (visitor_id, step, price_group) values ($1,'paid','A')",
          [VISITOR_A],
        ),
      ).rejects.toThrow(/permission denied/);
    });
  });

  it("the service role reads and appends journey events, but cannot rewrite them", async () => {
    const c = client(serviceUrl);
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_role', 'service', true)");
      await c.query(
        "insert into research.journey_events (visitor_id, from_step, step, price_group) values ($1,'joined','paywall_seen','A')",
        [VISITOR_A],
      );
      expect(
        await count(c, "select count(*)::int as n from research.journey_events where visitor_id = $1", [VISITOR_A]),
      ).toBe(2);
      await c.query("savepoint cancel_step");
      await c.query(
        "insert into research.journey_events (visitor_id, from_step, step, price_group) values ($1,'paid','cancelled','A')",
        [VISITOR_A],
      );
      await expect(
        c.query(
          "insert into research.journey_events (visitor_id, step, price_group) values ($1,'refunded','A')",
          [VISITOR_A],
        ),
      ).rejects.toThrow(/check constraint/);
      await c.query("rollback to savepoint cancel_step");
      await expect(
        c.query("update research.journey_events set step = 'paid'"),
      ).rejects.toThrow(/append-only/);
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
  });

  it("the /admin/checks queries run on the service role and return only trimmed ids", async () => {
    const c = client(serviceUrl);
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_role', 'service', true)");
      const consents = await latestConsents(c);
      const runs = await latestRuns(c);
      const journey = await latestJourneyEvents(c);
      expect(consents.length).toBeGreaterThan(0);
      expect(runs.length).toBeGreaterThan(0);
      expect(journey.length).toBeGreaterThan(0);
      for (const row of [...consents, ...runs, ...journey]) {
        expect(row.id.length).toBeLessThanOrEqual(8);
      }
      expect(Object.keys(consents[0]).sort()).toEqual(
        ["at", "channels", "code", "has_user", "has_visitor", "id", "language", "wording_version"],
      );
      expect(Object.keys(runs[0]).sort()).toEqual(["at", "has_visitor", "id", "source", "status"]);
      expect(Object.keys(journey[0]).sort()).toEqual(["at", "from_step", "id", "price_group", "reason", "step"]);
      expect(journey[0]).toMatchObject({ step: "joined", price_group: "A" });
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
  });

  it("an admin on the app role cannot run the journey check", async () => {
    await as(ADMIN, "admin", async (c) => {
      await expect(latestJourneyEvents(c)).rejects.toThrow(/permission denied/);
    });
  });

  it("the service role without the service GUC reads no journey events", async () => {
    const c = client(serviceUrl);
    await c.connect();
    try {
      expect(await count(c, "select count(*)::int as n from research.journey_events")).toBe(0);
    } finally {
      await c.end();
    }
  });

  it.each([
    ["a text answer", "q4", "still-regular"],
    ["a multi-select array", "q30", ["hot-flushes", "night-sweats"]],
  ])("the service role stores and reads back %s", async (_label, key, answer) => {
    const c = client(serviceUrl);
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_role', 'service', true)");
      await upsertRunItem(c, RUN_A, key, answer);
      expect((await listRunItems(c, RUN_A)).find((i) => i.question_key === key)?.answer).toEqual(answer);
      // Changed again: the upsert replaces it.
      const changed = Array.isArray(answer) ? ["none"] : "irregular";
      await upsertRunItem(c, RUN_A, key, changed);
      const items = await listRunItems(c, RUN_A);
      expect(items.find((i) => i.question_key === key)?.answer).toEqual(changed);
      const raw = await c.query<{ t: string }>(
        "select jsonb_typeof(answer) as t from web.questionnaire_items where run_id = $1 and question_key = $2",
        [RUN_A, key],
      );
      expect(raw.rows[0].t).toBe(Array.isArray(answer) ? "array" : "string");
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
  });

  it("keeps only the SHA-256 of a resume token, and finds the run by it (DB-0018)", async () => {
    const c = client(serviceUrl);
    await c.connect();
    const token = "launch-fix-resume-token-0123456789abcdef";
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_role', 'service', true)");
      const id = await insertRun(c, { token, user_id: null, version_id: VERSION, visitor_id: null, source: null });
      expect((await findRunByToken(c, token))?.id).toBe(id);
      expect(await findRunByToken(c, `${token}x`)).toBeNull();

      const row = await c.query<Record<string, unknown>>("select * from web.questionnaire_runs where id = $1", [id]);
      expect(row.rows[0]).not.toHaveProperty("idempotency_key");
      expect(Buffer.from(row.rows[0].resume_token_hash as Buffer).equals(resumeTokenHash(token))).toBe(true);
      // Nowhere in the row as text.
      const plain = await c.query("select 1 from web.questionnaire_runs r where r::text like $1", [`%${token}%`]);
      expect(plain.rowCount).toBe(0);

      expect(await submitRunByToken(c, token)).toBe(1);
      expect((await findRunByToken(c, token))?.status).toBe("submitted");
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
  });

  it("the service role writes audit events", async () => {
    const c = client(serviceUrl);
    await c.connect();
    try {
      // The service role has no BYPASSRLS; it identifies itself via the GUC.
      await c.query("select set_config('app.user_role', 'service', false)");
      await c.query(
        "insert into care.audit_events (action, entity) values ('test.service','audit')",
      );
      expect(await count(c, "select count(*)::int as n from care.audit_events")).toBe(2);
    } finally {
      await c.end();
    }
  });
});

/** A `withService`-shaped runner on its own client: one transaction per call. */
async function asService<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = client(serviceUrl);
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', '', true), set_config('app.user_role', 'service', true)");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

describe.skipIf(!ownerUrl)("email outbox and job runs", () => {
  const owner = ownerUrl ? client(ownerUrl) : null;

  beforeAll(async () => {
    await owner!.connect();
    await owner!.query("truncate table web.email_attachments, web.email_outbox, web.job_runs restart identity");
  });
  afterAll(async () => {
    await owner?.query("truncate table web.email_attachments, web.email_outbox, web.job_runs restart identity");
    await owner?.end();
  });

  const pending = (key: string) => ({
    idempotency_key: key,
    template: "blanket-kept" as const,
    language_code: "en" as const,
    to_address: "her@example.test",
  });

  it("an anonymous caller can queue a pending row, once per key, and cannot read it back", async () => {
    const c = client(appUrl);
    await c.connect();
    try {
      await c.query("select set_config('app.user_id', '', false), set_config('app.user_role', '', false)");
      expect(await enqueueEmail(c, pending("rls:anon"))).toBe(true);
      expect(await enqueueEmail(c, pending("rls:anon"))).toBe(false);
      await expect(c.query("select count(*) from web.email_outbox")).rejects.toThrow(/permission denied/);
      await expect(c.query("update web.email_outbox set status = 'sent'")).rejects.toThrow(/permission denied/);
      await expect(c.query("delete from web.email_outbox")).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
    expect(Number((await owner!.query("select count(*) from web.email_outbox where idempotency_key = 'rls:anon'")).rows[0].count)).toBe(1);
  });

  it("the app role cannot insert a row that is already sent", async () => {
    await as(A, "member", async (c) => {
      await expect(
        c.query(
          "insert into web.email_outbox (idempotency_key, template, to_address, status) values ('rls:sent','ses-test','x@example.test','sent')",
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });
  });

  it.each([["member", A], ["admin", ADMIN], ["superadmin", SUPER]])(
    "a %s on the app role cannot read the outbox or job runs",
    async (role, id) => {
      await as(id, role, async (c) => {
        await expect(latestOutbox(c)).rejects.toThrow(/permission denied/);
      });
      await as(id, role, async (c) => {
        await expect(latestJobRuns(c)).rejects.toThrow(/permission denied/);
      });
    },
  );

  it("2.5: the sweep run twice (and twice at once) sends one outbox row once", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await asService((c) => enqueueEmail(c, pending("rls:once")));

    const sends: string[] = [];
    const mailer = {
      send: async (email: { to: string }) => {
        sends.push(email.to);
        await new Promise((r) => setTimeout(r, 50));
        return { ok: true as const, messageId: "m-1" };
      },
    };
    const deps = { mailer, service: asService as never };

    const [a, b] = await Promise.all([dispatchEmails({}, deps), dispatchEmails({}, deps)]);
    const c2 = await dispatchEmails({}, deps);
    expect(sends).toEqual(["her@example.test"]);
    expect(a.sent + b.sent + c2.sent).toBe(1);

    const row = (await owner!.query("select status, to_address, attempts, provider_message_id from web.email_outbox")).rows[0];
    expect(row).toEqual({ status: "sent", to_address: null, attempts: 1, provider_message_id: "m-1" });
  });

  it("a failed send waits for a later sweep, then stops as failed with its address cleared", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await asService((c) => enqueueEmail(c, pending("rls:fail")));
    const deps = {
      mailer: { send: async () => ({ ok: false as const, code: "MessageRejected" }) },
      service: asService as never,
    };
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 1, sent: 0, retry: 1, failed: 0, lastError: "MessageRejected" });
    // Still inside the ten-minute wait: not claimed again.
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 0, sent: 0, retry: 0, failed: 0 });

    await owner!.query("update web.email_outbox set attempts = 4, claimed_at = now() - interval '11 minutes'");
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 1, sent: 0, retry: 0, failed: 1, lastError: "MessageRejected" });
    const row = (await owner!.query("select status, to_address, last_error from web.email_outbox")).rows[0];
    expect(row).toEqual({ status: "failed", to_address: null, last_error: "MessageRejected" });
  });

  const meet = {
    doctorName: "Naidoo",
    doctorFullName: "Priya Naidoo",
    town: "Durbanville",
    doctorLanguages: "English",
    doctorIntro: "I have worked with women in midlife for twelve years.",
    feeFrom: "650",
    bookingUrl: "https://calendly.com/mandi-naidoo/30min",
  };

  it("2c.4: a sent row has its address and params cleared", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await asService((c) => enqueueEmail(c, { ...pending("rls:params"), template: "meet-doctor", params: meet }));
    expect((await owner!.query("select params from web.email_outbox")).rows[0].params).toEqual(meet);

    const sent: { fromName?: string; html?: string }[] = [];
    const deps = {
      mailer: {
        send: async (email: { fromName?: string; html?: string }) => {
          sent.push(email);
          return { ok: true as const, messageId: "m-2c" };
        },
      },
      service: asService as never,
    };
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 1, sent: 1, retry: 0, failed: 0 });
    expect(sent[0].fromName).toBe("Mandi");
    expect(sent[0].html).toContain("Dr Priya Naidoo");
    const row = (await owner!.query("select status, to_address, params from web.email_outbox")).rows[0];
    expect(row).toEqual({ status: "sent", to_address: null, params: null });
  });

  it("2c.4: a row that finally fails has its address and params cleared", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await asService((c) => enqueueEmail(c, { ...pending("rls:params-fail"), template: "meet-doctor", params: meet }));
    await owner!.query("update web.email_outbox set attempts = 4");
    const deps = {
      mailer: { send: async () => ({ ok: false as const, code: "MessageRejected" }) },
      service: asService as never,
    };
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 1, sent: 0, retry: 0, failed: 1, lastError: "MessageRejected" });
    const row = (await owner!.query("select status, to_address, params from web.email_outbox")).rows[0];
    expect(row).toEqual({ status: "failed", to_address: null, params: null });
  });

  it("2c.4: a stored row with a health-looking field is never sent, and is cleared", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    // Written past the domain check on purpose, as a bad caller might.
    await owner!.query(
      "insert into web.email_outbox (idempotency_key, template, to_address, params) values ('rls:bad','meet-doctor','her@example.test',$1::jsonb)",
      [JSON.stringify({ ...meet, score: "64" })],
    );
    let sends = 0;
    const deps = {
      mailer: { send: async () => (sends++, { ok: true as const, messageId: "never" }) },
      service: asService as never,
    };
    expect(await dispatchEmails({}, deps)).toEqual({ claimed: 1, sent: 0, retry: 0, failed: 1, lastError: "InvalidParams" });
    expect(sends).toBe(0);
    const row = (await owner!.query("select status, to_address, params, last_error from web.email_outbox")).rows[0];
    expect(row).toEqual({ status: "failed", to_address: null, params: null, last_error: "InvalidParams" });
  });

  it("the table refuses a sent or failed row that still holds params, and params that aren't an object", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await expect(
      owner!.query(
        `insert into web.email_outbox (idempotency_key, template, status, params) values ('rls:kept','results','sent','{"joinUrl":"x"}')`,
      ),
    ).rejects.toThrow(/email_outbox_params_cleared/);
    await expect(
      owner!.query(
        `insert into web.email_outbox (idempotency_key, template, to_address, params) values ('rls:arr','results','a@b.c','["x"]')`,
      ),
    ).rejects.toThrow(/email_outbox_params_object/);
    await expect(
      owner!.query(`insert into web.email_outbox (idempotency_key, template, to_address) values ('rls:t','score-report','a@b.c')`),
    ).rejects.toThrow(/email_outbox_template_check/);
  });

  it("an anonymous caller can queue a row with params but still cannot read any back", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    const c = client(appUrl);
    await c.connect();
    try {
      await c.query("select set_config('app.user_id', '', false), set_config('app.user_role', '', false)");
      expect(
        await enqueueEmail(c, { ...pending("rls:anon-params"), template: "results", params: { joinUrl: "https://staging.joinmandi.co.za/join" } }),
      ).toBe(true);
      await expect(c.query("select params from web.email_outbox")).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });

  // ── Stage 4: the results PDF while its email waits ──────────────
  const PDF = { filename: "My-Mandi-results.pdf", content_type: "application/pdf" as const, content: new Uint8Array([37, 80, 68, 70, 45]) };
  const resultsRow = (key: string) => ({
    ...pending(key),
    template: "results" as const,
    params: { joinUrl: `${emailContext().origin}/join/language` },
  });

  async function anon<T>(fn: (c: Client) => Promise<T>): Promise<T> {
    const c = client(appUrl);
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_id', '', true), set_config('app.user_role', '', true)");
      const out = await fn(c);
      await c.query("commit");
      return out;
    } catch (err) {
      await c.query("rollback").catch(() => {});
      throw err;
    } finally {
      await c.end();
    }
  }

  it("4.4: an anonymous caller attaches her PDF to her waiting results email, and cannot read, change or delete it", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await anon(async (c) => {
      await enqueueEmail(c, resultsRow("rls:pdf"));
      await insertEmailAttachment(c, "rls:pdf", 0, PDF);
    });
    await anon(async (c) => {
      await expect(c.query("select content from web.email_attachments")).rejects.toThrow(/permission denied/);
    });
    await anon(async (c) => {
      await expect(c.query("update web.email_attachments set filename = 'x.pdf'")).rejects.toThrow(/permission denied/);
    });
    await anon(async (c) => {
      await expect(c.query("delete from web.email_attachments")).rejects.toThrow(/permission denied/);
    });
    expect(await asService((c) => attachmentsFor(c, "rls:pdf"))).toEqual([PDF]);
  });

  it("an attachment is refused for any other email, a sent one, or a key that doesn't exist", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await anon((c) => enqueueEmail(c, pending("rls:not-results")));
    await expect(anon((c) => insertEmailAttachment(c, "rls:not-results", 0, PDF))).rejects.toThrow(/attachment refused/);
    await expect(anon((c) => insertEmailAttachment(c, "rls:nothing", 0, PDF))).rejects.toThrow(/attachment refused/);
    await asService((c) => enqueueEmail(c, resultsRow("rls:gone")));
    await owner!.query("update web.email_outbox set status = 'sent', to_address = null, params = null where idempotency_key = 'rls:gone'");
    await expect(anon((c) => insertEmailAttachment(c, "rls:gone", 0, PDF))).rejects.toThrow(/attachment refused/);
    await expect(
      owner!.query("insert into web.email_attachments (idempotency_key, filename, content_type, content) values ('rls:gone', '../x.pdf', 'application/pdf', '\\x25')"),
    ).rejects.toThrow(/check constraint|attachment refused/);
    expect(Number((await owner!.query("select count(*) from web.email_attachments")).rows[0].count)).toBe(0);
  });

  it("4.4: the sweep sends the PDF attached, then the PDF is deleted with the address", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await anon(async (c) => {
      await enqueueEmail(c, resultsRow("rls:send-pdf"));
      await insertEmailAttachment(c, "rls:send-pdf", 0, PDF);
    });
    const sent: { attachments?: { filename: string; content: Uint8Array }[]; text: string }[] = [];
    const mailer = {
      send: async (email: (typeof sent)[number]) => {
        sent.push(email);
        return { ok: true as const, messageId: "m-pdf" };
      },
    };
    const res = await dispatchEmails({ key: "rls:send-pdf" }, { mailer, service: asService as never });
    expect(res.sent).toBe(1);
    expect(sent[0].attachments?.[0].filename).toBe("My-Mandi-results.pdf");
    expect(Array.from(sent[0].attachments![0].content)).toEqual(Array.from(PDF.content));
    expect(Number((await owner!.query("select count(*) from web.email_attachments")).rows[0].count)).toBe(0);
    const row = (await owner!.query("select status, to_address, params from web.email_outbox where idempotency_key = 'rls:send-pdf'")).rows[0];
    expect(row).toEqual({ status: "sent", to_address: null, params: null });
  });

  it("a results email that finally fails takes its PDF with it, and erasing the row erases the PDF", async () => {
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    await anon(async (c) => {
      await enqueueEmail(c, resultsRow("rls:fail-pdf"));
      await insertEmailAttachment(c, "rls:fail-pdf", 0, PDF);
      await enqueueEmail(c, resultsRow("rls:erase-pdf"));
      await insertEmailAttachment(c, "rls:erase-pdf", 0, PDF);
    });
    await owner!.query("update web.email_outbox set status = 'failed', to_address = null, params = null where idempotency_key = 'rls:fail-pdf'");
    expect(Number((await owner!.query("select count(*) from web.email_attachments where idempotency_key = 'rls:fail-pdf'")).rows[0].count)).toBe(0);
    await asService((c) => c.query("delete from web.email_outbox where idempotency_key = 'rls:erase-pdf'"));
    expect(Number((await owner!.query("select count(*) from web.email_attachments")).rows[0].count)).toBe(0);
  });

  it("the service role records job runs and /admin/checks shows template, status, job, result and time only", async () => {
    const id = await asService((c) => startJobRun(c, "sweep"));
    await asService((c) => finishJobRun(c, id, "ok", { sent: 1 }));
    const [outbox, runs] = await asService(async (c) => [await latestOutbox(c), await latestJobRuns(c)] as const);
    expect(Object.keys(outbox[0]).sort()).toEqual(["at", "status", "template"]);
    expect(runs[0]).toMatchObject({ job: "sweep", result: "ok" });
    expect(Object.keys(runs[0]).sort()).toEqual(["at", "job", "result"]);
  });
});

describe.skipIf(!ownerUrl)("payments: webhook inbox and journey (Stage 3b)", () => {
  const owner = ownerUrl ? client(ownerUrl) : null;
  const KEY = "sk_test_dbtests1";
  const PAYER = "99999999-9999-4999-8999-999999999991";
  const DECLINED = "99999999-9999-4999-8999-999999999992";
  const RETURNER = "99999999-9999-4999-8999-999999999993";
  const BUSI = "busi@example.test";
  const dispatched: string[] = [];

  let lookupStatus = "success";
  let lookupLog: unknown = null;
  const fetchImpl = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("/transaction/initialize")) {
      return Response.json({ status: true, data: { authorization_url: "https://checkout.paystack.com/db" } });
    }
    const visitor = u.match(/mandi-([0-9a-f-]{36})/)?.[1] ?? PAYER;
    return Response.json({
      status: true,
      data: {
        domain: "test",
        status: lookupStatus,
        log: lookupLog,
        metadata: { pilot_visitor_id: visitor },
        customer: { email: "her@example.test" },
      },
    });
  }) as typeof fetch;
  const provider = new PaystackProvider(async () => ({ secretKey: KEY, plans: { A: "PLN_a", B: "PLN_b" } }), fetchImpl);
  const deps = {
    service: asService as never,
    provider,
    alertTo: BUSI,
    dispatch: async (opts: { key: string }) => {
      dispatched.push(opts.key);
    },
  };

  const event = (type: string, id: number, visitorId: string, status: string) =>
    JSON.stringify({
      event: type,
      data: {
        id,
        domain: "test",
        status,
        reference: `mandi-${visitorId}`,
        amount: 14900,
        metadata: { pilot_visitor_id: visitorId },
        customer: { email: "her@example.test" },
        authorization: { last4: "4081" },
      },
    });
  const signed = (raw: string, key = KEY) => new Headers({ "x-paystack-signature": createHmac("sha512", key).update(raw).digest("hex") });

  async function steps(visitorId: string): Promise<string[]> {
    const r = await owner!.query("select step from research.journey_events where visitor_id = $1 order by id", [visitorId]);
    return r.rows.map((x: { step: string }) => x.step);
  }
  const inboxCount = async () => Number((await owner!.query("select count(*)::int as n from web.payment_webhook_inbox")).rows[0].n);

  beforeAll(async () => {
    await owner!.connect();
    await owner!.query("truncate table web.payment_webhook_inbox, web.email_attachments, web.email_outbox restart identity");
    await owner!.query("delete from research.visitors where visitor_id = any($1)", [[PAYER, DECLINED, RETURNER]]);
    await owner!.query(
      `insert into research.visitors (visitor_id, price_group, source) values ($1,'B','direct'), ($2,'A','fb'), ($3,'A','share')`,
      [PAYER, DECLINED, RETURNER],
    );
    await owner!.query(
      `insert into research.journey_events (visitor_id, step, price_group) values ($1,'joined','B'), ($2,'joined','A'), ($3,'joined','A')`,
      [PAYER, DECLINED, RETURNER],
    );
  });
  afterAll(async () => {
    await owner?.query("truncate table web.payment_webhook_inbox, web.email_attachments, web.email_outbox restart identity");
    await owner?.query("delete from research.visitors where visitor_id = any($1)", [[PAYER, DECLINED, RETURNER]]);
    await owner?.end();
  });

  it.each([[null, null], ["member", A], ["admin", ADMIN], ["superadmin", SUPER]])(
    "the app role (%s) can neither read nor write the inbox",
    async (role, id) => {
      await as(id, role, async (c) => {
        await expect(latestPaymentInbox(c)).rejects.toThrow(/permission denied/);
      });
      await as(id, role, async (c) => {
        await expect(
          c.query("insert into web.payment_webhook_inbox (provider, event_id, event_type) values ('paystack','x','y')"),
        ).rejects.toThrow(/permission denied/);
      });
    },
  );

  it("Join Mandi puts her at the paywall, then sends her to Paystack", async () => {
    const out = await beginCheckout({ visitor_id: PAYER, price_group: "B" }, "her@example.test", deps);
    expect(out).toEqual({ kind: "redirect", url: "https://checkout.paystack.com/db" });
    expect(await steps(PAYER)).toEqual(["joined", "paywall_seen"]);
  });

  it("3.2: a webhook with a wrong signature is a 401 and stores nothing", async () => {
    const raw = event("charge.success", 101, PAYER, "success");
    expect(await receiveWebhook("paystack", raw, signed(raw, "sk_test_wrongkey"), deps)).toEqual({ status: 401 });
    expect(await receiveWebhook("paystack", raw, new Headers(), deps)).toEqual({ status: 401 });
    expect(await inboxCount()).toBe(0);
    expect(await steps(PAYER)).toEqual(["joined", "paywall_seen"]);
  });

  it("3.6: opening /join/success before the webhook shows 'confirming' and marks nothing", async () => {
    lookupStatus = "success";
    const back = await paymentReturn({ visitor_id: PAYER, price_group: "B" }, `mandi-${PAYER}`, deps);
    expect(back).toMatchObject({ view: "confirming", step: "paywall_seen", amountCents: 14900 });
    const direct = await paymentReturn({ visitor_id: PAYER, price_group: "B" }, null, deps);
    expect(direct.view).toBe("paywall");
    expect(await steps(PAYER)).toEqual(["joined", "paywall_seen"]);
  });

  it("3.3: the same event replayed: one inbox row, one state change", async () => {
    const raw = event("charge.success", 102, PAYER, "success");
    const first = await receiveWebhook("paystack", raw, signed(raw), deps);
    const again = await receiveWebhook("paystack", raw, signed(raw), deps);
    expect(first).toEqual({ status: 200, inboxId: expect.any(Number) });
    expect(again).toEqual({ status: 200, inboxId: null });
    expect(await inboxCount()).toBe(1);

    const id = (first as { inboxId: number }).inboxId;
    const results = await Promise.all([processInboxEvent(id, deps), processInboxEvent(id, deps)]);
    expect(results.sort()).toEqual(["paid", null].sort());
    expect(await processInboxEvent(id, deps)).toBeNull();
    expect(await steps(PAYER)).toEqual(["joined", "paywall_seen", "paid"]);

    const row = (await owner!.query("select summary, processed_at, result from web.payment_webhook_inbox")).rows[0];
    expect(row.result).toBe("paid");
    expect(row.processed_at).not.toBeNull();
    expect(JSON.stringify(row.summary)).not.toMatch(/her@example|4081/);

    const back = await paymentReturn({ visitor_id: PAYER, price_group: "B" }, null, deps);
    expect(back).toMatchObject({ view: "success", amountCents: 14900 });
  });

  it("a declined card: payment_failed, one alert to Busi only, not paid; then a good card pays", async () => {
    await beginCheckout({ visitor_id: DECLINED, price_group: "A" }, "her2@example.test", deps);
    const failed = event("charge.failed", 201, DECLINED, "failed");
    const r1 = await receiveWebhook("paystack", failed, signed(failed), deps);
    expect(await processInboxEvent((r1 as { inboxId: number }).inboxId, deps)).toBe("payment_failed");
    expect(await steps(DECLINED)).toEqual(["joined", "paywall_seen", "payment_failed"]);

    const outbox = (await owner!.query("select template, to_address, params from web.email_outbox")).rows;
    expect(outbox).toEqual([{ template: "payment-failed-alert", to_address: BUSI, params: null }]);
    expect(dispatched).toEqual([`payment-failed:paystack:mandi-${DECLINED}`]);

    lookupStatus = "failed";
    const back = await paymentReturn({ visitor_id: DECLINED, price_group: "A" }, null, deps);
    expect(back.view).toBe("failed");

    const paid = event("charge.success", 202, DECLINED, "success");
    const r2 = await receiveWebhook("paystack", paid, signed(paid), deps);
    expect(await processInboxEvent((r2 as { inboxId: number }).inboxId, deps)).toBe("paid");
    expect(await steps(DECLINED)).toEqual(["joined", "paywall_seen", "payment_failed", "paid"]);
  });

  it("a failure after she has paid changes nothing and alerts no one", async () => {
    const late = event("charge.failed", 301, PAYER, "failed");
    const r = await receiveWebhook("paystack", late, signed(late), deps);
    expect(await processInboxEvent((r as { inboxId: number }).inboxId, deps)).toBe("already_paid");
    expect(await steps(PAYER)).toEqual(["joined", "paywall_seen", "paid"]);
    expect(dispatched).toHaveLength(1);
  });

  it("return path: closed without trying goes back to the paywall and records nothing", async () => {
    const her = { visitor_id: RETURNER, price_group: "A" as const };
    await beginCheckout(her, "her3@example.test", deps);
    lookupStatus = "abandoned";
    lookupLog = { attempts: 0, errors: 0 };
    expect(await handlePaymentReturn(her, `mandi-${RETURNER}`, deps)).toBe("/join");
    expect(await steps(RETURNER)).toEqual(["joined", "paywall_seen"]);
  });

  it("return path: a declined first payment (no webhook) records payment_failed once per reference and alerts once", async () => {
    const her = { visitor_id: RETURNER, price_group: "A" as const };
    const ref = `mandi-${RETURNER}`;
    dispatched.length = 0;
    await owner!.query("truncate table web.email_attachments, web.email_outbox restart identity");
    lookupStatus = "abandoned";
    lookupLog = { attempts: 1, errors: 1 };

    expect(await handlePaymentReturn(her, ref, deps)).toBe(`/join/failed?reference=${ref}`);
    expect(await handlePaymentReturn(her, ref, deps)).toBe(`/join/failed?reference=${ref}`);
    expect(await steps(RETURNER)).toEqual(["joined", "paywall_seen", "payment_failed"]);
    const outbox = (await owner!.query("select idempotency_key, to_address from web.email_outbox")).rows;
    expect(outbox).toEqual([{ idempotency_key: `payment-failed:paystack:${ref}`, to_address: BUSI }]);
    expect(dispatched).toEqual([`payment-failed:paystack:${ref}`]);

    // A webhook for the same failed attempt, if Paystack ever sends one, alerts no one again.
    const failed = event("charge.failed", 401, RETURNER, "failed");
    const r = await receiveWebhook("paystack", failed, signed(failed), deps);
    expect(await processInboxEvent((r as { inboxId: number }).inboxId, deps)).toBe("payment_failed_again");
    expect((await owner!.query("select count(*)::int as n from web.email_outbox")).rows[0].n).toBe(1);
  });

  it("return path: verify saying success never records paid; only the webhook does", async () => {
    const her = { visitor_id: RETURNER, price_group: "A" as const };
    const ref = `mandi-${RETURNER}`;
    lookupStatus = "success";
    lookupLog = null;
    expect(await handlePaymentReturn(her, ref, deps)).toBe(`/join/success?reference=${ref}`);
    expect(await steps(RETURNER)).toEqual(["joined", "paywall_seen", "payment_failed"]);

    const paid = event("charge.success", 402, RETURNER, "success");
    const r = await receiveWebhook("paystack", paid, signed(paid), deps);
    expect(await processInboxEvent((r as { inboxId: number }).inboxId, deps)).toBe("paid");
    expect(await handlePaymentReturn(her, ref, deps)).toBe("/join/success");
    expect(await steps(RETURNER)).toEqual(["joined", "paywall_seen", "payment_failed", "paid"]);
  });

  it("return path: a reference that isn't hers is ignored", async () => {
    const her = { visitor_id: DECLINED, price_group: "A" as const };
    lookupStatus = "failed";
    expect(await handlePaymentReturn(her, `mandi-${RETURNER}`, deps)).toBe("/join/success");
    expect(await handlePaymentReturn(null, `mandi-${RETURNER}`, deps)).toBe("/join");
  });

  it("/admin/checks shows provider, type, processed and time only", async () => {
    const rows = await asService((c) => latestPaymentInbox(c));
    expect(rows.length).toBe(6);
    expect(Object.keys(rows[0]).sort()).toEqual(["at", "processed", "provider", "type"]);
    expect(rows[0]).toMatchObject({ provider: "paystack", type: "charge.success", processed: true });
  });
});

describe.skipIf(!ownerUrl)("joining (Stage 5): member contact, visitor link, C5 channels", () => {
  const owner = ownerUrl ? client(ownerUrl) : null;
  const HER = "99999999-9999-4999-8999-999999999991";
  const OTHER = "99999999-9999-4999-8999-999999999992";
  const STAFF = "99999999-9999-4999-8999-999999999993";
  const HER_VISITOR = "99999999-9999-4999-8999-99999999aaa1";
  const HER_RUN = "99999999-9999-4999-8999-99999999bbb1";
  const FINISHED_VISITOR = "99999999-9999-4999-8999-99999999aaa2";
  const FINISHED_RUN = "99999999-9999-4999-8999-99999999bbb2";

  beforeAll(async () => {
    if (!owner) return;
    await owner.connect();
    await owner.query(`delete from web.users where id in ($1,$2,$3)`, [HER, OTHER, STAFF]);
    await owner.query(`delete from research.visitors where visitor_id = $1`, [HER_VISITOR]);
    await owner.query(
      `insert into web.users (id, email, role) values ($1,'her@example.test','member'),($2,'other@example.test','member'),($3,'staff@example.test','admin')`,
      [HER, OTHER, STAFF],
    );
    await owner.query(
      `insert into research.visitors (visitor_id, price_group, source) values ($1,'A','direct')`,
      [HER_VISITOR],
    );
    await owner.query(
      `insert into web.questionnaire_versions (id, version, definition, published_at)
       values ($1,'v-join','{}'::jsonb, now()) on conflict do nothing`,
      [VERSION],
    );
    await owner.query(
      `insert into web.questionnaire_runs (id, user_id, version_id, visitor_id) values ($1, null, $2, $3)`,
      [HER_RUN, VERSION, HER_VISITOR],
    );
    // A visitor who finished her questionnaire before she had an account.
    await owner.query(
      `insert into web.questionnaire_runs (id, user_id, version_id, visitor_id, status, submitted_at)
       values ($1, null, $2, $3, 'submitted', now())`,
      [FINISHED_RUN, VERSION, FINISHED_VISITOR],
    );
    await owner.query(
      `insert into web.questionnaire_items (run_id, question_key, answer) values ($1,'q1','"2"'::jsonb)`,
      [FINISHED_RUN],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.query(`delete from web.questionnaire_runs where id in ($1,$2)`, [HER_RUN, FINISHED_RUN]);
    await owner.query(`delete from research.visitors where visitor_id = $1`, [HER_VISITOR]);
    await owner.query(`delete from web.users where id in ($1,$2,$3)`, [HER, OTHER, STAFF]);
    await owner.end();
  });

  it("a member keeps her own cellphone; no one else on the app role reads or writes it", async () => {
    await as(HER, "member", async (c) => {
      await saveMemberPhone(c, HER, "+27820000000");
      await saveMemberPhone(c, HER, "+27830000000");
      expect((await findMemberContact(c, HER))?.phone).toBe("+27830000000");
      await expect(saveMemberPhone(c, OTHER, "+27820000000")).rejects.toThrow(/row-level security/);
    });
    await owner!.query(`insert into web.member_contact (user_id, phone) values ($1,'+27820000000')`, [HER]);
    await as(OTHER, "member", async (c) => {
      expect(await findMemberContact(c, HER)).toBeNull();
      expect(await count(c, "select count(*)::int as n from web.member_contact")).toBe(0);
      await c.query("update web.member_contact set phone = '+27840000000' where user_id = $1", [HER]);
    });
    await as(null, null, async (c) => {
      expect(await count(c, "select count(*)::int as n from web.member_contact")).toBe(0);
    });
    await as(STAFF, "admin", async (c) => {
      expect((await findMemberContact(c, HER))?.phone).toBe("+27820000000");
    });
  });

  it("only a +27 cellphone is stored", async () => {
    await as(OTHER, "member", async (c) => {
      await expect(saveMemberPhone(c, OTHER, "0820000000")).rejects.toThrow(/member_contact_phone_check/);
    });
  });

  it("the service role links her visitor to one account, claims its runs and saves what matters most", async () => {
    await asService(async (c) => {
      expect(await linkVisitorToUser(c, HER_VISITOR, HER)).toBe(true);
      expect(await linkVisitorToUser(c, HER_VISITOR, HER)).toBe(true);
      expect(await linkVisitorToUser(c, HER_VISITOR, OTHER)).toBe(false);
      expect(await claimVisitorRuns(c, HER_VISITOR, HER)).toBe(1);
      expect(await claimVisitorRuns(c, HER_VISITOR, OTHER)).toBe(0);
      await setPaidReason(c, HER_VISITOR, "diary");
      const visitor = await findVisitorByUser(c, HER);
      expect(visitor).toMatchObject({ visitor_id: HER_VISITOR, user_id: HER, paid_reason: "diary" });
    });
    await as(HER, "member", async (c) => {
      // The research schema stays out of the app role's reach, her own row included.
      await expect(findVisitorByUser(c, HER)).rejects.toThrow(/permission denied/);
    });
  });

  it("a submitted run with no account is claimed once; after that it stays immutable", async () => {
    const immutable = /submitted and immutable/;
    // Before the claim: only user_id from null may change, nothing alongside it.
    await expect(
      owner!.query(`update web.questionnaire_runs set user_id = $2, status = 'abandoned' where id = $1`, [FINISHED_RUN, HER]),
    ).rejects.toThrow(immutable);
    await expect(
      owner!.query(`update web.questionnaire_runs set status = 'abandoned' where id = $1`, [FINISHED_RUN]),
    ).rejects.toThrow(immutable);

    await asService(async (c) => {
      expect(await claimVisitorRuns(c, FINISHED_VISITOR, HER)).toBe(1);
      expect(await claimVisitorRuns(c, FINISHED_VISITOR, OTHER)).toBe(0);
    });
    const run = await owner!.query(`select user_id, status from web.questionnaire_runs where id = $1`, [FINISHED_RUN]);
    expect(run.rows[0]).toEqual({ user_id: HER, status: "submitted" });

    // After the claim: its user_id, status and answers are all refused.
    await expect(
      owner!.query(`update web.questionnaire_runs set user_id = $2 where id = $1`, [FINISHED_RUN, OTHER]),
    ).rejects.toThrow(immutable);
    await expect(
      owner!.query(`update web.questionnaire_runs set user_id = null where id = $1`, [FINISHED_RUN]),
    ).rejects.toThrow(immutable);
    await expect(
      owner!.query(`update web.questionnaire_runs set status = 'in_progress' where id = $1`, [FINISHED_RUN]),
    ).rejects.toThrow(immutable);
    await expect(
      owner!.query(`update web.questionnaire_items set answer = '"0"'::jsonb where run_id = $1`, [FINISHED_RUN]),
    ).rejects.toThrow(immutable);
    const items = await owner!.query(`select answer from web.questionnaire_items where run_id = $1`, [FINISHED_RUN]);
    expect(items.rows).toEqual([{ answer: "2" }]);
  });

  it("C5 carries email and WhatsApp channels; no other code carries any", async () => {
    await as(HER, "member", async (c) => {
      await writeConsent(c, { code: "C5", language: "en", userId: HER, channels: ["email", "whatsapp"] });
      await expect(
        c.query(
          `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, channels)
           values ('C5','v','h',$1,array['phone'])`,
          [HER],
        ),
      ).rejects.toThrow(/consent_records_channels_check/);
    });
    await as(HER, "member", async (c) => {
      await expect(
        c.query(
          `insert into care.consent_records (consent_code, wording_version, wording_hash, user_id, channels)
           values ('C2','v','h',$1,array['email'])`,
          [HER],
        ),
      ).rejects.toThrow(/consent_records_channels_check/);
    });
  });

  it("erasing her account unlinks her visitor and removes her cellphone", async () => {
    await asService(async (c) => {
      await linkVisitorToUser(c, HER_VISITOR, HER);
      await deleteUserRow(c, HER);
    });
    const visitor = await owner!.query(`select user_id from research.visitors where visitor_id = $1`, [HER_VISITOR]);
    expect(visitor.rows[0].user_id).toBeNull();
    expect(Number((await owner!.query(`select count(*)::int as n from web.member_contact where user_id = $1`, [HER])).rows[0].n)).toBe(0);
  });
});

describe.skipIf(!ownerUrl)("password reset links (Stage 5)", () => {
  const owner = ownerUrl ? client(ownerUrl) : null;
  const HER = "99999999-9999-4999-8999-999999999995";
  const NONCE = "AbCdEfGhIjKlMnOpQrStUvWx";

  beforeAll(async () => {
    if (!owner) return;
    await owner.connect();
    await owner.query(`delete from web.users where id = $1`, [HER]);
    await owner.query(`insert into web.users (id, email, role) values ($1,'Reset@Example.test','member')`, [HER]);
  });
  afterAll(async () => {
    if (!owner) return;
    await owner.query(`delete from web.users where id = $1`, [HER]);
    await owner.end();
  });

  it("the service role finds her by email whatever the case, and uses a link once", async () => {
    await asService(async (c) => {
      expect(await findUserByEmail(c, "reset@example.TEST")).toMatchObject({ id: HER });
      expect(await findUserByEmail(c, "nobody@example.test")).toBeNull();
      expect(await markResetLinkUsed(c, NONCE, HER)).toBe(true);
      expect(await markResetLinkUsed(c, NONCE, HER)).toBe(false);
    });
  });

  it.each([[null, null], ["member", HER], ["admin", ADMIN]])("the app role (%s) can neither read nor write used links", async (role, id) => {
    await as(id, role, async (c) => {
      await expect(c.query("select * from web.password_reset_uses")).rejects.toThrow(/permission denied/);
    });
    await as(id, role, async (c) => {
      await expect(markResetLinkUsed(c, "ZyXwVuTsRqPoNmLkJiHgFeDc", HER)).rejects.toThrow(/permission denied/);
    });
  });

  it("the outbox takes the password-reset template", async () => {
    await asService((c) =>
      enqueueEmail(c, { idempotency_key: `password-reset:${NONCE}`, template: "password-reset", language_code: "af", to_address: "reset@example.test", params: { resetUrl: "https://staging.joinmandi.co.za/signin/reset?token=AbcDef123456" } }),
    );
    expect(Number((await owner!.query(`select count(*)::int n from web.email_outbox where template = 'password-reset'`)).rows[0].n)).toBe(1);
    await owner!.query(`delete from web.email_outbox where template = 'password-reset'`);
  });

  it("erasing her account removes her used links", async () => {
    await asService((c) => deleteUserRow(c, HER));
    expect(Number((await owner!.query(`select count(*)::int n from web.password_reset_uses where user_id = $1`, [HER])).rows[0].n)).toBe(0);
  });
});
