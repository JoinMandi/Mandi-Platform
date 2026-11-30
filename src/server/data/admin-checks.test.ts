import { describe, expect, it } from "vitest";
import type { Db } from "@/server/db/pool";
import { CHECK_ROWS, latestConsents, latestJourneyEvents, latestRuns } from "./admin-checks";

/** A fake Db that records the SQL it was given. */
function fakeDb(rows: unknown[] = []) {
  const calls: { text: string; values?: unknown[] }[] = [];
  const db = {
    query: async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      return { rows, rowCount: rows.length, command: "SELECT", oid: 0, fields: [] };
    },
  } as unknown as Db;
  return { db, calls };
}

/** The select list, lower-cased, without the FROM clause and beyond. */
function selectList(sql: string): string {
  return sql.toLowerCase().split(/\bfrom\b/)[0];
}

const FORBIDDEN = [
  "answer",
  "score",
  "email",
  "user_id",
  "visitor_id as",
  "meta",
  "ip_hash",
  "ua_hash",
  "wording_hash",
  "idempotency_key",
  "run_id",
  "landing",
];

describe.each([
  ["latestConsents", latestConsents, "care.consent_records"],
  ["latestRuns", latestRuns, "web.questionnaire_runs"],
  ["latestJourneyEvents", latestJourneyEvents, "research.journey_events"],
] as const)("%s", (_name, fn, table) => {
  it(`reads the last ${CHECK_ROWS} rows of ${table}`, async () => {
    const { db, calls } = fakeDb();
    await fn(db);
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toContain(`from ${table}`);
    expect(calls[0].text).toMatch(/order by \w+ desc/);
    expect(calls[0].values).toEqual([10]);
  });

  it("cuts the id to 8 characters and selects nothing sensitive", async () => {
    const { db, calls } = fakeDb();
    await fn(db);
    // The one exception to "no meta": the "Not now" reason code, and nothing else from meta.
    // Account and visitor ids only ever appear as a yes/no.
    const select = selectList(calls[0].text)
      .replace("meta->>'reason'           as reason", "")
      .replace("(user_id is not null)", "");
    expect(select).toContain("left(id::text, 8)");
    expect(select).not.toMatch(/select \*/);
    for (const word of FORBIDDEN) expect(select).not.toContain(word);
    // Visitor ids only ever appear as a yes/no.
    expect(select.replace("(visitor_id is not null)", "")).not.toContain("visitor_id");
  });

  it("returns the rows it read", async () => {
    const row = { id: "1a2b3c4d" };
    const { db } = fakeDb([row]);
    expect(await fn(db)).toEqual([row]);
  });
});

describe("latestJourneyEvents reason", () => {
  it("reads only the reason code out of meta", async () => {
    const { db, calls } = fakeDb();
    await latestJourneyEvents(db);
    const select = selectList(calls[0].text);
    expect(select.match(/meta/g)).toHaveLength(1);
    expect(select).toContain("meta->>'reason'");
  });
});
