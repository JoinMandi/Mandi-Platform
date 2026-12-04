import { describe, expect, it } from "vitest";
import {
  diaryAdaptiveOn,
  diaryItems,
  diarySix,
  diaryStreak,
  isDiaryItem,
  lowEnergyRuleFires,
  readDiaryDay,
  scaleFor,
} from "./member-diary";
import { questions } from "./questions";

function answers(base: number, overrides: Record<number, number> = {}): Record<number, unknown> {
  const out: Record<number, unknown> = {};
  for (const q of questions) if (q.type === "scale") out[q.id] = base;
  return { ...out, ...overrides };
}

describe("the diary's six (TP25)", () => {
  it("takes the six highest answers on her latest blanket", () => {
    const six = diarySix(answers(0, { 29: 3, 18: 3, 26: 2, 7: 2, 36: 2, 12: 1, 40: 1 }));
    expect(six).toEqual([18, 29, 7, 26, 36, 12]);
  });

  it("breaks ties by question order", () => {
    expect(diarySix(answers(2))).toEqual([6, 7, 8, 9, 10, 11]);
    expect(diarySix(answers(1, { 43: 3, 6: 3 }))).toEqual([6, 43, 7, 8, 9, 10]);
  });

  it("never picks self-harm, 'not yourself', sleep (asked daily) or the impact questions", () => {
    const six = diarySix(answers(0, { 16: 3, 17: 3, 20: 3, 44: 3, 45: 3, 48: 3 }));
    expect(six).not.toContain(16);
    expect(six).not.toContain(17);
    expect(six).not.toContain(20);
    expect(six.some((id) => id >= 44)).toBe(false);
  });

  it("changes when a new blanket is made", () => {
    expect(diarySix(answers(0, { 18: 3 }))[0]).toBe(18);
    expect(diarySix(answers(0, { 26: 3 }))[0]).toBe(26);
  });

  it("puts mood, energy and sleep first, every day", () => {
    expect(diaryItems(answers(0, { 29: 3 })).slice(0, 4)).toEqual(["mood", "energy", "sleep", "q29"]);
    expect(diaryItems(null)).toEqual(["mood", "energy", "sleep"]);
  });

  it("uses the board's pill scales", () => {
    expect(scaleFor("mood")).toBe("mood");
    expect(scaleFor("energy")).toBe("energy");
    expect(scaleFor("sleep")).toBe("severity");
    expect(scaleFor("q29")).toBe("severity");
  });
});

describe("a diary day", () => {
  const items = diaryItems(answers(0, { 29: 3 })).slice(0, 4);

  it("needs every item, 0 to 3", () => {
    expect(readDiaryDay({ mood: "2", energy: 1, sleep: "0", q29: "3" }, items)).toEqual([
      { item: "mood", value: 2 },
      { item: "energy", value: 1 },
      { item: "sleep", value: 0 },
      { item: "q29", value: 3 },
    ]);
    expect(readDiaryDay({ mood: "2", energy: 1, sleep: "0" }, items)).toBeNull();
    expect(readDiaryDay({ mood: "4", energy: 1, sleep: "0", q29: "3" }, items)).toBeNull();
  });

  it("knows its items", () => {
    expect(isDiaryItem("q29")).toBe(true);
    expect(isDiaryItem("q17")).toBe(false);
    expect(isDiaryItem("hot-flushes")).toBe(false);
  });
});

describe("the streak", () => {
  it("counts days in a row ending today, or yesterday before today is saved", () => {
    expect(diaryStreak(["2026-12-14", "2026-12-15", "2026-12-16"], "2026-12-16")).toBe(3);
    expect(diaryStreak(["2026-12-14", "2026-12-15"], "2026-12-16")).toBe(2);
    expect(diaryStreak(["2026-12-13", "2026-12-15", "2026-12-16"], "2026-12-16")).toBe(2);
    expect(diaryStreak(["2026-12-10"], "2026-12-16")).toBe(0);
    expect(diaryStreak([], "2026-12-16")).toBe(0);
  });
});

describe("the low-energy rule (TP25b)", () => {
  it("is off unless DIARY_ADAPTIVE_ENABLED is exactly true", () => {
    expect(diaryAdaptiveOn(undefined)).toBe(false);
    expect(diaryAdaptiveOn("1")).toBe(false);
    expect(diaryAdaptiveOn("true")).toBe(true);
  });

  it("fires on three days in a row of Very low or Low energy", () => {
    expect(lowEnergyRuleFires({ "2026-12-14": 0, "2026-12-15": 1, "2026-12-16": 1 }, "2026-12-16")).toBe(true);
    expect(lowEnergyRuleFires({ "2026-12-13": 0, "2026-12-14": 1, "2026-12-15": 0 }, "2026-12-16")).toBe(true);
  });

  it("does not fire on an Okay day or a gap", () => {
    expect(lowEnergyRuleFires({ "2026-12-14": 0, "2026-12-15": 2, "2026-12-16": 1 }, "2026-12-16")).toBe(false);
    expect(lowEnergyRuleFires({ "2026-12-13": 0, "2026-12-15": 0, "2026-12-16": 0 }, "2026-12-16")).toBe(false);
  });
});
