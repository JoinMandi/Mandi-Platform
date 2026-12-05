import { describe, expect, it } from "vitest";
import { buildSummary, DIARY_DAYS, diaryRows, summaryFlags } from "./doctor-summary";

describe("summaryFlags", () => {
  it("flags Q17 and Q43 at 2 or 3, and Q54's named conditions", () => {
    expect(summaryFlags({ 17: 1, 43: 1, 54: ["none"] })).toEqual({ safety: false, q43: false, q54: [] });
    expect(summaryFlags({ 17: 2, 43: 3, 54: ["cardiovascular", "not-sure", "none"] })).toEqual({
      safety: true,
      q43: true,
      q54: ["cardiovascular", "not-sure"],
    });
  });
});

describe("diaryRows", () => {
  it("one value per day for 30 days, daily items first, then her six", () => {
    const rows = diaryRows(
      [
        { entry_date: "2027-01-07", item: "q29", value: 2 },
        { entry_date: "2027-01-07", item: "mood", value: 3 },
        { entry_date: "2026-12-09", item: "mood", value: 1 },
        { entry_date: "2026-12-01", item: "sleep", value: 1 },
      ],
      "2027-01-07",
    );
    expect(rows.map((r) => r.item)).toEqual(["mood", "q29"]);
    expect(rows[0].values).toHaveLength(DIARY_DAYS);
    expect(rows[0].values[0]).toBe(1);
    expect(rows[0].values[DIARY_DAYS - 1]).toBe(3);
    expect(rows[1].values.filter((v) => v !== null)).toEqual([2]);
  });
});

describe("buildSummary", () => {
  it("is empty but safe without a questionnaire", () => {
    expect(buildSummary([], [], "2027-01-07")).toMatchObject({ latest: null, score: null, hardest: [], sections: [] });
  });
});
