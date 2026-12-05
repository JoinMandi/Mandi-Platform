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
  planLines,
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

  it("keep exactly doctor profiles (and their contacts), questionnaire definitions, languages, job runs and the logs", () => {
    expect([...KEEP_TABLES].sort()).toEqual(
      [
        "web.doctor_profiles",
        "web.doctor_contacts",
        "web.questionnaire_versions",
        "web.languages",
        "web.job_runs",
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
