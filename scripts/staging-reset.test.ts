import { describe, expect, it } from "vitest";
import {
  CONFIRM_PHRASE,
  DELETE_ORDER,
  KEEP_TABLES,
  RefusedError,
  WIPE_TABLES,
  checkKeepInCognito,
  checkTarget,
  findKeepAccount,
  main,
  parseConfirm,
  parseKeepEmail,
  pilotId,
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

  const cognito = (over: { user?: unknown; groups?: string[]; missing?: boolean } = {}) => ({
    getUser: async () => {
      if (over.missing) throw Object.assign(new Error("nope"), { name: "UserNotFoundException" });
      return over.user ?? { enabled: true, sub: SUB };
    },
    groupsOf: async () => over.groups ?? ["superadmin"],
  });

  it("must exist in Cognito, enabled, with the same sub, in the superadmin group", async () => {
    await expect(checkKeepInCognito(cognito(), "dev@joinmandi.com", SUB)).resolves.toBeUndefined();
    await expect(checkKeepInCognito(cognito({ missing: true }), "d@j.com", SUB)).rejects.toThrow(/does not exist/);
    await expect(checkKeepInCognito(cognito({ user: { enabled: false, sub: SUB } }), "d@j.com", SUB)).rejects.toThrow(
      /disabled/,
    );
    await expect(checkKeepInCognito(cognito({ user: { enabled: true, sub: "other" } }), "d@j.com", SUB)).rejects.toThrow(
      /sub does not match/,
    );
    await expect(checkKeepInCognito(cognito({ groups: ["admin"] }), "d@j.com", SUB)).rejects.toThrow(
      /superadmin group/,
    );
  });
});

describe("table lists", () => {
  it("delete every wiped table, and no table is both wiped and kept", () => {
    expect([...DELETE_ORDER].sort()).toEqual([...WIPE_TABLES].sort());
    expect(WIPE_TABLES.filter((t: string) => KEEP_TABLES.includes(t))).toEqual([]);
  });

  it("name any table the script doesn't cover", () => {
    expect(unlistedTables(["web.users", "web.content", "care.new_health_table"])).toEqual(["care.new_health_table"]);
  });

  it("formats pilot IDs", () => {
    expect(pilotId(1)).toBe("P-0001");
    expect(pilotId(142)).toBe("P-0142");
  });
});
