import { createHash } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * Stage 7a against the database, at the RLS level: her intake answers are
 * readable by her and through her doctor link only (7a.2), and the link stops
 * working the moment she withdraws C3 or is moved to another doctor (7a.3).
 */

const ownerUrl = process.env.TEST_DATABASE_URL;
const appUrl = process.env.TEST_APP_DATABASE_URL ?? "postgres://mandi_app:localdev@localhost:5433/mandi_test";

const HER = "7a000000-0000-4000-8000-000000000001";
const OTHER = "7a000000-0000-4000-8000-000000000002";
const CLINICIAN = "7a000000-0000-4000-8000-000000000003";
const ADMIN = "7a000000-0000-4000-8000-000000000004";
const HER_VISITOR = "7a000000-0000-4000-8000-0000000000a1";
const OTHER_VISITOR = "7a000000-0000-4000-8000-0000000000a2";
const DOCTOR = "7a000000-0000-4000-8000-0000000000d1";
const DOCTOR_2 = "7a000000-0000-4000-8000-0000000000d2";
const USERS = [HER, OTHER, CLINICIAN, ADMIN];
const VISITORS = [HER_VISITOR, OTHER_VISITOR];

const TOKEN = "a".repeat(64);
const HASH = createHash("sha256").update(TOKEN).digest("hex");
const OTHER_HASH = createHash("sha256").update("b".repeat(64)).digest("hex");

async function as(
  ctx: { user?: string; role?: string; link?: string },
  fn: (c: Client) => Promise<void>,
) {
  const c = new Client({ connectionString: appUrl });
  await c.connect();
  try {
    await c.query("begin");
    await c.query(
      "select set_config('app.user_id', $1, true), set_config('app.user_role', $2, true), set_config('app.doctor_link', $3, true)",
      [ctx.user ?? "", ctx.role ?? "", ctx.link ?? ""],
    );
    await fn(c);
  } finally {
    await c.query("rollback").catch(() => {});
    await c.end();
  }
}

async function intakeUsers(c: Client): Promise<string[]> {
  const r = await c.query<{ user_id: string }>("select user_id from care.intake_answers order by user_id");
  return r.rows.map((x) => x.user_id);
}

/** The consent ledger is append-only; in the test database only, its trigger is skipped to clean up. */
async function deleteConsents(owner: Client, where: string, params: unknown[]) {
  await owner.query("begin");
  await owner.query("set local session_replication_role = replica");
  await owner.query(`delete from care.consent_records where ${where}`, params);
  await owner.query("commit");
}

async function cleanUp(owner: Client) {
  await owner.query("delete from care.doctor_links where user_id = any($1)", [USERS]);
  await owner.query("delete from care.intake_answers where user_id = any($1)", [USERS]);
  await owner.query("delete from care.appointments where user_id = any($1)", [USERS]);
  await deleteConsents(owner, "user_id = any($1) or visitor_id = any($2)", [USERS, VISITORS]);
  await owner.query("delete from research.journey_events where visitor_id = any($1)", [VISITORS]);
  await owner.query("delete from research.visitors where visitor_id = any($1)", [VISITORS]);
  await owner.query("delete from web.doctor_profiles where id = any($1)", [[DOCTOR, DOCTOR_2]]);
  await owner.query("delete from web.users where id = any($1)", [USERS]);
}

describe.skipIf(!ownerUrl)("Stage 7a doctor link and RLS", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;

  beforeAll(async () => {
    if (!owner) return;
    await owner.connect();
    await cleanUp(owner);
    await owner.query(
      `insert into web.users (id, email, role) values
         ($1,'7a-her@example.test','member'), ($2,'7a-other@example.test','member'),
         ($3,'7a-clin@example.test','clinician'), ($4,'7a-admin@example.test','admin')`,
      USERS,
    );
    await owner.query(
      `insert into web.doctor_profiles (id, name, published) values ($1,'Dr Link Test',true), ($2,'Dr Cover Test',true)`,
      [DOCTOR, DOCTOR_2],
    );
    await owner.query(
      `insert into research.visitors (visitor_id, price_group, source, user_id) values
         ($1,'A','direct',$3), ($2,'A','direct',$4)`,
      [HER_VISITOR, OTHER_VISITOR, HER, OTHER],
    );
    for (const v of VISITORS) {
      await owner.query(
        `insert into research.journey_events (visitor_id, step, price_group, meta, occurred_at) values
           ($1,'paid','A','{}', now() - interval '3 days'),
           ($1,'matched','A', jsonb_build_object('doctor_id',$2::text), now() - interval '2 days')`,
        [v, DOCTOR],
      );
    }
    await owner.query(
      `insert into care.consent_records (user_id, visitor_id, consent_code, action, wording_version, wording_hash, recorded_at)
       values ($1,$2,'C3','granted','C3-test','hash', now() - interval '3 days'),
              ($3,$4,'C3','granted','C3-test','hash', now() - interval '3 days')`,
      [HER, HER_VISITOR, OTHER, OTHER_VISITOR],
    );
    await owner.query(
      `insert into care.intake_answers (user_id, answers) values ($1,'{"going_on":"hers"}'), ($2,'{"going_on":"other"}')`,
      [HER, OTHER],
    );
    await owner.query(
      `insert into care.doctor_links (user_id, visitor_id, doctor_id, token_hash) values ($1,$2,$3,$4)`,
      [HER, HER_VISITOR, DOCTOR, HASH],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
  });

  // Each test starts from the live state; the C3 and move tests add rows they then remove.
  beforeEach(async () => {
    if (owner) await deleteConsents(owner, "user_id = $1 and action = 'withdrawn'", [HER]);
    await owner?.query(
      "delete from research.journey_events where visitor_id = $1 and step = 'matched' and meta->>'doctor_id' = $2",
      [HER_VISITOR, DOCTOR_2],
    );
  });

  it("7a.2: she reads her own intake answers only", async () => {
    await as({ user: HER, role: "member" }, async (c) => {
      expect(await intakeUsers(c)).toEqual([HER]);
    });
  });

  it("7a.2: her doctor link reads her intake answers and nobody else's", async () => {
    await as({ link: HASH }, async (c) => {
      expect(await intakeUsers(c)).toEqual([HER]);
      const info = await c.query("select pilot_no, doctor_id from care.doctor_link_info()");
      expect(info.rows).toHaveLength(1);
      expect(info.rows[0].doctor_id).toBe(DOCTOR);
    });
  });

  it("7a.2: another member, a clinician, an admin, anonymous and a wrong link get nothing of hers", async () => {
    await as({ user: OTHER, role: "member" }, async (c) => expect(await intakeUsers(c)).toEqual([OTHER]));
    await as({ user: CLINICIAN, role: "clinician" }, async (c) => expect(await intakeUsers(c)).toEqual([]));
    await as({ user: ADMIN, role: "admin" }, async (c) => expect(await intakeUsers(c)).toEqual([]));
    await as({}, async (c) => expect(await intakeUsers(c)).toEqual([]));
    await as({ link: OTHER_HASH }, async (c) => {
      expect(await intakeUsers(c)).toEqual([]);
      expect((await c.query("select * from care.doctor_link_info()")).rows).toHaveLength(0);
    });
  });

  it("the app role cannot read the links table or treatment rows at all", async () => {
    await as({ link: HASH }, async (c) => {
      await expect(c.query("select * from care.doctor_links")).rejects.toThrow(/permission denied/);
    });
    await as({ user: HER, role: "member" }, async (c) => {
      await expect(c.query("select * from care.treatment_plan_rows")).rejects.toThrow(/permission denied/);
    });
  });

  it("7a.3: withdrawing C3 stops the link at once", async () => {
    await owner!.query(
      `insert into care.consent_records (user_id, visitor_id, consent_code, action, wording_version, wording_hash)
       values ($1,$2,'C3','withdrawn','C3-test','hash')`,
      [HER, HER_VISITOR],
    );
    await as({ link: HASH }, async (c) => {
      expect(await intakeUsers(c)).toEqual([]);
      expect((await c.query("select * from care.doctor_link_info()")).rows).toHaveLength(0);
      expect((await c.query("select care.doctor_link_opened() as first")).rows[0].first).toBe(false);
    });
    // She still sees her own.
    await as({ user: HER, role: "member" }, async (c) => expect(await intakeUsers(c)).toEqual([HER]));
  });

  it("7a.3: moving her to another doctor stops the old doctor's link", async () => {
    await owner!.query(
      `insert into research.journey_events (visitor_id, step, price_group, meta)
       values ($1,'matched','A', jsonb_build_object('doctor_id',$2::text))`,
      [HER_VISITOR, DOCTOR_2],
    );
    await as({ link: HASH }, async (c) => expect(await intakeUsers(c)).toEqual([]));
  });

  it("logs the first open once", async () => {
    await owner!.query("update care.doctor_links set first_opened_at = null where token_hash = $1", [HASH]);
    await as({ link: HASH }, async (c) => {
      expect((await c.query("select care.doctor_link_opened() as first")).rows[0].first).toBe(true);
      expect((await c.query("select care.doctor_link_opened() as first")).rows[0].first).toBe(false);
    });
  });

  it("she can change her answers until her first appointment starts", async () => {
    await as({ user: HER, role: "member" }, async (c) => {
      const r = await c.query("update care.intake_answers set answers = '{\"going_on\":\"changed\"}' where user_id = $1", [HER]);
      expect(r.rowCount).toBe(1);
    });
    await owner!.query(
      `insert into care.appointments (user_id, visitor_id, doctor_id, kind, starts_at, source)
       values ($1,$2,$3,'first', now() - interval '1 minute','manual')`,
      [HER, HER_VISITOR, DOCTOR],
    );
    try {
      await as({ user: HER, role: "member" }, async (c) => {
        await expect(
          c.query("update care.intake_answers set answers = '{\"going_on\":\"late\"}' where user_id = $1", [HER]),
        ).rejects.toThrow(/row-level security/);
      });
    } finally {
      await owner!.query("delete from care.appointments where user_id = $1", [HER]);
    }
  });
});
