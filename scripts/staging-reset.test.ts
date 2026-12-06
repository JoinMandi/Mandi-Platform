import { describe, expect, it } from "vitest";
import {
  CONFIRM_PHRASE,
  CREATED_COLUMN,
  DELETE_ORDER,
  KEEP_TABLES,
  RefusedError,
  STAGING_SINCE,
  WIPE_TABLES,
  checkKeepInCognito,
  checkTarget,
  findKeepAccount,
  main,
  olderThanStaging,
  parseConfirm,
  parseKeepEmail,
  pilotId,
  plan,
  planLines,
  reset,
  unlistedTables,
} from "./staging-reset.mjs";

const STAGING = "postgres://mandi_admin:x@mandi-staging.abc123xyz.af-south-1.rds.amazonaws.com:5432/mandi";
const SUB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("staging reset guards", () => {
  it("is a dry run without --confirm, and refuses any other phrase", () => {
    expect(parseConfirm([])).toBeNull();
    expect(parseConfirm(["--confirm", CONFIRM_PHRASE])).toBe(CONFIRM_PHRASE);
    expect(parseConfirm([`--confirm=${CONFIRM_PHRASE}`])).toBe(CONFIRM_PHRASE);
    expect(() => parseConfirm(["--confirm"])).toThrow(RefusedError);
    expect(() => parseConfirm(["--confirm", "yes"])).toThrow(RefusedError);
    expect(() => parseConfirm(["--confirm", "reset production"])).toThrow(RefusedError);
    expect(() => parseConfirm(["--force"])).toThrow(RefusedError);
  });

  it("requires KEEP_EMAIL", () => {
    expect(() => parseKeepEmail(undefined)).toThrow(/KEEP_EMAIL is required/);
    expect(() => parseKeepEmail("  ")).toThrow(RefusedError);
    expect(() => parseKeepEmail("not-an-email")).toThrow(RefusedError);
    expect(parseKeepEmail(" Dev@JoinMandi.com ")).toBe("dev@joinmandi.com");
  });

  it("accepts only the staging RDS instance's mandi database", () => {
    expect(checkTarget(STAGING, {})).toBe("staging");
    expect(() => checkTarget(undefined, {})).toThrow(RefusedError);
    expect(() => checkTarget(STAGING.replace(/\/mandi$/, "/postgres"), {})).toThrow(RefusedError);
    for (const host of [
      "mandi-production.abc123xyz.af-south-1.rds.amazonaws.com",
      "mandi-prod.abc123xyz.af-south-1.rds.amazonaws.com",
      "mandi-staging.abc123xyz.eu-west-1.rds.amazonaws.com",
      "mandi-staging.abc123xyz.af-south-1.rds.amazonaws.com.evil.example",
      "db",
      "localhost",
    ]) {
      expect(() => checkTarget(`postgres://u:p@${host}:5432/mandi`, {}), host).toThrow(RefusedError);
    }
  });

  it("accepts localhost only with STAGING_RESET_LOCAL_TEST=1, and never a remote host with it", () => {
    const env = { STAGING_RESET_LOCAL_TEST: "1" };
    expect(checkTarget("postgres://u:p@localhost:5433/mandi", env)).toBe("local");
    expect(checkTarget("postgres://u:p@127.0.0.1:5433/mandi_reset", env)).toBe("local");
    expect(() => checkTarget("postgres://u:p@mandi-production.x.af-south-1.rds.amazonaws.com/mandi", env)).toThrow(RefusedError);
    expect(() => checkTarget("postgres://u:p@localhost.example.com/mandi", env)).toThrow(RefusedError);
  });

  it("main refuses before connecting: no --confirm phrase, no KEEP_EMAIL, not staging", async () => {
    const base = { DATABASE_URL: STAGING, KEEP_EMAIL: "dev@joinmandi.com" };
    await expect(main({ argv: ["--confirm", "yes"], env: base })).rejects.toThrow(RefusedError);
    await expect(main({ argv: [], env: { DATABASE_URL: STAGING } })).rejects.toThrow(/KEEP_EMAIL/);
    await expect(
      main({ argv: [], env: { ...base, DATABASE_URL: "postgres://u:p@localhost:5433/mandi" } }),
    ).rejects.toThrow(/not the staging database/);
  });
});

describe("the kept account", () => {
  const dbWith = (rows: { id: string; role: string }[]) => ({
    query: async () => ({ rows }),
  });

  it("must be exactly one web.users row with role superadmin", async () => {
    await expect(findKeepAccount(dbWith([]), "dev@joinmandi.com")).rejects.toThrow(/no account/);
    await expect(findKeepAccount(dbWith([{ id: SUB, role: "admin" }]), "dev@joinmandi.com")).rejects.toThrow(
      /role is admin, not superadmin/,
    );
    await expect(
      findKeepAccount(dbWith([{ id: SUB, role: "superadmin" }, { id: SUB, role: "superadmin" }]), "x@y.z"),
    ).rejects.toThrow(/more than one/);
    await expect(findKeepAccount(dbWith([{ id: SUB, role: "superadmin" }]), "dev@joinmandi.com")).resolves.toEqual({
      id: SUB,
      role: "superadmin",
    });
  });

  const cognito = (over: { user?: unknown; missing?: boolean } = {}) => ({
    getUser: async () => {
      if (over.missing) throw Object.assign(new Error("nope"), { name: "UserNotFoundException" });
      return over.user ?? { enabled: true, sub: SUB };
    },
  });

  it("must exist in Cognito, enabled, with the same sub as web.users", async () => {
    await expect(checkKeepInCognito(cognito(), "dev@joinmandi.com", SUB)).resolves.toBeUndefined();
    await expect(checkKeepInCognito(cognito({ missing: true }), "d@j.com", SUB)).rejects.toThrow(/does not exist/);
    await expect(checkKeepInCognito(cognito({ user: { enabled: false, sub: SUB } }), "d@j.com", SUB)).rejects.toThrow(
      /disabled/,
    );
    await expect(checkKeepInCognito(cognito({ user: { enabled: true, sub: "other" } }), "d@j.com", SUB)).rejects.toThrow(
      /sub does not match/,
    );
  });

  it("asks Cognito for the user only (AdminGetUser), never its groups", async () => {
    const calls: string[] = [];
    const only = { getUser: async (email: string) => (calls.push(email), { enabled: true, sub: SUB }) };
    await expect(checkKeepInCognito(only, "dev@joinmandi.com", SUB)).resolves.toBeUndefined();
    expect(calls).toEqual(["dev@joinmandi.com"]);
  });

  it("passes other Cognito errors through rather than calling them a missing user", async () => {
    const denied = { getUser: async () => Promise.reject(Object.assign(new Error("denied"), { name: "AccessDeniedException" })) };
    await expect(checkKeepInCognito(denied, "d@j.com", SUB)).rejects.toThrow(/denied/);
    await expect(checkKeepInCognito(denied, "d@j.com", SUB)).rejects.not.toBeInstanceOf(RefusedError);
  });
});

describe("table lists", () => {
  it("delete every wiped table, and no table is both wiped and kept", () => {
    expect([...DELETE_ORDER].sort()).toEqual([...WIPE_TABLES].sort());
    expect(WIPE_TABLES.filter((t: string) => KEEP_TABLES.includes(t))).toEqual([]);
  });

  it("empty the Phase 1 leftovers and the doctor applications, and keep the tables", () => {
    for (const t of [
      "web.content",
      "web.content_translations",
      "web.events",
      "web.event_translations",
      "web.stories",
      "web.clinic_directory",
      "web.exhibition_signups",
    ]) {
      expect(WIPE_TABLES, t).toContain(t);
    }
  });

  it("empty the test doctors, their contacts, their onboarding and the job history", () => {
    for (const t of [
      "web.doctor_profiles",
      "web.doctor_contacts",
      "web.doctor_onboarding",
      "web.doctor_onboarding_links",
      "web.job_runs",
    ]) {
      expect(WIPE_TABLES, t).toContain(t);
    }
  });

  it("delete everything that names a doctor before the doctors", () => {
    const at = (t: string) => DELETE_ORDER.indexOf(t);
    // care.appointments.doctor_id has no cascade; links and contacts cascade, but go first so the counts are the script's own.
    for (const t of [
      "care.appointment_outcomes",
      "care.appointments",
      "care.doctor_links",
      "web.doctor_contacts",
      "web.doctor_onboarding",
      "web.doctor_onboarding_links",
      "research.journey_events",
    ]) {
      expect(at(t), t).toBeLessThan(at("web.doctor_profiles"));
    }
  });

  it("keep exactly questionnaire definitions, languages and the logs", () => {
    expect([...KEEP_TABLES].sort()).toEqual(
      [
        "web.questionnaire_versions",
        "web.languages",
        "web.admin_audit_log",
        "care.audit_events",
        "care.popia_deletion_log",
      ].sort(),
    );
  });

  it("give every table a created-date column (only languages has none)", () => {
    const all = ["web.users", ...WIPE_TABLES, ...KEEP_TABLES].sort();
    expect(Object.keys(CREATED_COLUMN).sort()).toEqual(all);
    expect(all.filter((t) => CREATED_COLUMN[t as keyof typeof CREATED_COLUMN] === null)).toEqual(["web.languages"]);
  });

  it("delete onboarding links before the onboarding answers", () => {
    expect(DELETE_ORDER.indexOf("web.doctor_onboarding_links")).toBeLessThan(DELETE_ORDER.indexOf("web.doctor_onboarding"));
  });

  it("name any table the script doesn't cover", () => {
    expect(unlistedTables(["web.users", "web.content", "care.new_health_table"])).toEqual(["care.new_health_table"]);
  });

  it("formats pilot IDs", () => {
    expect(pilotId(1)).toBe("P-0001");
    expect(pilotId(142)).toBe("P-0142");
  });
});

describe("the dry run's dates", () => {
  const dates = (over: Partial<Record<string, unknown>> = {}) => ({
    earliest: "2026-11-26",
    latest: "2026-12-04",
    updated: false,
    older: 0,
    olderDelete: 0,
    undated: 0,
    undatedDelete: 0,
    noColumn: false,
    ...over,
  });
  const plan = {
    rows: [
      { table: "web.users", delete: 92, keep: 1, dates: dates({ earliest: "2026-10-01", older: 2, olderDelete: 1 }) },
      { table: "web.content", delete: 3, keep: 0, dates: dates({ earliest: "2025-06-01", latest: "2025-07-02", older: 3, olderDelete: 3 }) },
      { table: "care.checkins", delete: 4, keep: 0, dates: dates({ undated: 2, undatedDelete: 2 }) },
      { table: "web.member_contact", delete: 1, keep: 0, dates: dates({ updated: true }) },
      { table: "web.pilot_alerts", delete: 0, keep: 0, dates: dates({ earliest: null, latest: null }) },
      { table: "web.languages", delete: 0, keep: 4, dates: dates({ earliest: null, latest: null, noColumn: true }) },
    ],
    unlinked: [{ label: "care.popia_deletion_log (deleted_by set to null)", rows: 0 }],
    nextPilot: 89,
  };

  it("staging started on 2026-11-25", () => {
    expect(STAGING_SINCE).toBe("2026-11-25");
  });

  it("lists tables with rows made before staging, or with undated rows, and nothing else", () => {
    expect(olderThanStaging(plan.rows)).toEqual([
      "web.users: 2 rows made before 2026-11-25, 1 to delete, earliest 2026-10-01",
      "web.content: 3 rows made before 2026-11-25, 3 to delete, earliest 2025-06-01",
      "care.checkins: 2 rows with no date, 2 to delete",
    ]);
    expect(olderThanStaging(plan.rows.slice(3))).toEqual([]);
  });

  it("prints per table the counts, then the earliest and latest date, then the check list", () => {
    const lines = planLines(plan);
    expect(lines.find((l: string) => l.includes("web.content "))).toMatch(/web\.content\s+3\s+0\s+2025-06-01\s+2025-07-02$/);
    expect(lines.find((l: string) => l.includes("web.member_contact"))).toMatch(/2026-11-26\s+2026-12-04\s+\(last changed\)$/);
    expect(lines.find((l: string) => l.includes("web.pilot_alerts"))).toMatch(/0\s+0\s+-$/);
    expect(lines.find((l: string) => l.includes("web.languages"))).toMatch(/\(no date column\)$/);
    const at = lines.indexOf("OLDER THAN STAGING, CHECK BEFORE DELETING (rows made before 2026-11-25):");
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe("  web.users: 2 rows made before 2026-11-25, 1 to delete, earliest 2026-10-01");
    expect(planLines({ ...plan, rows: plan.rows.slice(3) })).toContain("  none");
  });
});

/**
 * A stand-in database: row counts per table, enough for plan() and reset().
 * It answers the script's own queries by shape and fails on any other.
 */
function fakeDb(counts: Record<string, number>, keepId: string) {
  const rows = { ...counts };
  let seq = { last_value: 89, is_called: true };
  const query = async (sql: string, params: unknown[] = []) => {
    const q = sql.replace(/\s+/g, " ").trim();
    let m: RegExpMatchArray | null;
    if (/^(set local|alter table care\.consent_records (dis|en)able trigger)/.test(q)) return { rows: [], rowCount: 0 };
    if (q.startsWith("alter sequence research.pilot_no_seq restart with 1")) {
      seq = { last_value: 1, is_called: false };
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith("select last_value, is_called from research.pilot_no_seq")) return { rows: [seq], rowCount: 1 };
    if (q.startsWith("select to_char(min(")) {
      return { rows: [{ earliest: null, latest: null, older: 0, older_delete: 0, undated: 0, undated_delete: 0 }], rowCount: 1 };
    }
    if (q.startsWith("select tgenabled from pg_trigger")) return { rows: [{ tgenabled: "O" }], rowCount: 1 };
    if (q === "select role from web.users where id = $1") return { rows: params[0] === keepId ? [{ role: "superadmin" }] : [], rowCount: 1 };
    if ((m = q.match(/^select count\(\*\)::int as n from (\S+) where (.*)$/))) {
      const [, table, where] = m;
      if (!(table in rows)) throw new Error(`fake: no table ${table}`);
      const n = where === "true" ? rows[table] : table === "web.users" && where === "id <> $1" ? rows[table] - 1 : 0;
      return { rows: [{ n }], rowCount: 1 };
    }
    if ((m = q.match(/^delete from (\S+)( where id <> \$1)?$/))) {
      const table = m[1];
      const n = m[2] ? rows[table] - 1 : rows[table];
      rows[table] -= n;
      return { rows: [], rowCount: n };
    }
    if (q.startsWith("insert into web.admin_audit_log")) {
      rows["web.admin_audit_log"] += 1;
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`fake: unexpected query ${q.slice(0, 60)}`);
  };
  return { db: { query }, rows };
}

describe("a reset run", () => {
  it("leaves doctor profiles, contacts, onboarding and job runs empty, and keeps questionnaire versions, languages and the logs", async () => {
    const counts: Record<string, number> = { "web.users": 93 };
    for (const t of WIPE_TABLES) counts[t] = 3;
    Object.assign(counts, {
      "web.doctor_profiles": 5,
      "web.doctor_contacts": 2,
      "web.doctor_onboarding": 4,
      "web.doctor_onboarding_links": 4,
      "web.job_runs": 40,
    });
    Object.assign(counts, {
      "web.questionnaire_versions": 1,
      "web.languages": 4,
      "web.admin_audit_log": 12,
      "care.audit_events": 30,
      "care.popia_deletion_log": 2,
    });
    const { db, rows } = fakeDb(counts, SUB);

    const before = await plan(db, SUB);
    expect(before.rows.find((r: { table: string }) => r.table === "web.doctor_profiles")).toMatchObject({ delete: 5, keep: 0 });
    await reset(db, SUB, before);

    expect(rows["web.doctor_profiles"]).toBe(0);
    expect(rows["web.doctor_contacts"]).toBe(0);
    expect(rows["web.doctor_onboarding"]).toBe(0);
    expect(rows["web.doctor_onboarding_links"]).toBe(0);
    expect(rows["web.job_runs"]).toBe(0);
    for (const t of WIPE_TABLES) expect(rows[t], t).toBe(0);
    expect(rows["web.users"]).toBe(1);
    expect(rows["web.questionnaire_versions"]).toBe(1);
    expect(rows["web.languages"]).toBe(4);
    expect(rows["care.popia_deletion_log"]).toBe(2);
    expect(rows["care.audit_events"]).toBe(30);
    // The admin audit log keeps its rows and gains the one "staging reset" row.
    expect(rows["web.admin_audit_log"]).toBe(13);
  });
});
