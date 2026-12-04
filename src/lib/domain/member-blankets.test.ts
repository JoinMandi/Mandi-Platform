import { describe, expect, it } from "vitest";
import {
  blanketHistory,
  blanketKind,
  blanketView,
  changedMostArea,
  goldenPatches,
  harderPatches,
  type MemberRun,
} from "./member-blankets";
import { buildQuilt } from "./quilt";
import { questions } from "./questions";

/** Every rated question at one value, with overrides. */
function answers(base: number, overrides: Record<number, number> = {}): Record<number, unknown> {
  const out: Record<number, unknown> = {};
  for (const q of questions) if (q.type === "scale") out[q.id] = base;
  return { ...out, ...overrides };
}

describe("golden patches (TP24b)", () => {
  it("is golden where the latest answer is lower than the first", () => {
    const first = answers(2);
    const latest = answers(2, { 18: 1, 20: 0, 29: 3 });
    expect(goldenPatches(first, latest)).toEqual([18, 20]);
  });

  it("is not golden where the answer is the same or higher", () => {
    expect(goldenPatches(answers(1), answers(1))).toEqual([]);
    expect(goldenPatches(answers(1), answers(2))).toEqual([]);
  });

  it("never turns the sensitive questions golden", () => {
    expect(goldenPatches(answers(3), answers(3, { 16: 0, 17: 0 }))).toEqual([]);
  });

  it("only compares questions answered on both blankets", () => {
    const first = answers(2);
    delete first[18];
    expect(goldenPatches(first, answers(2, { 18: 0 }))).toEqual([]);
    expect(goldenPatches(answers(2, { 34: "__na__" as unknown as number }), answers(2, { 34: 0 }))).toEqual([]);
  });

  it("lists the patches that got harder", () => {
    expect(harderPatches(answers(1), answers(1, { 26: 3 }))).toEqual([26]);
  });

  it("draws exactly those patches golden, with no easter egg", () => {
    const latest = answers(1, { 18: 0 });
    const visible = questions.filter((q) => !q.skipCondition || !q.skipCondition(latest));
    const patches = buildQuilt(visible, latest, null, { golden: [18] });
    expect(patches.filter((p) => p.isGolden).map((p) => p.questionId)).toEqual([18]);
    expect(buildQuilt(visible, latest, null, { golden: [] }).some((p) => p.isGolden)).toBe(false);
  });
});

describe("the area that changed the most", () => {
  it("names the area with the biggest drop", () => {
    // 18 and 19 are heat and sleep (nervous-system).
    expect(changedMostArea(answers(2), answers(2, { 18: 0, 19: 0, 26: 1 }))).toBe("nervous-system");
  });

  it("is null on a tie or when nothing got better", () => {
    expect(changedMostArea(answers(2), answers(2, { 18: 1, 26: 1 }))).toBeNull();
    expect(changedMostArea(answers(1), answers(2))).toBeNull();
  });
});

describe("blanket history", () => {
  const runs: MemberRun[] = [
    { id: "c", answers: answers(1), at: "2027-04-07T08:00:00Z" },
    { id: "a", answers: answers(2), at: "2026-12-14T08:00:00Z" },
    { id: "b", answers: answers(2, { 18: 0 }), at: "2027-01-25T08:00:00Z" },
  ];

  it("orders oldest first and names each blanket", () => {
    const history = blanketHistory(runs);
    expect(history.map((b) => [b.id, b.kind])).toEqual([
      ["a", "start"],
      ["b", "sixWeeks"],
      ["c", "fourMonths"],
    ]);
    expect(history[0].golden).toEqual([]);
    expect(history[1].golden).toEqual([18]);
    expect(history[2].score).toBeLessThan(history[0].score);
  });

  it("calls a redo within five weeks 'answered again'", () => {
    expect(blanketKind(1, "2026-12-10T08:00:00Z", "2026-12-12T08:00:00Z")).toBe("again");
    expect(blanketKind(1, "2026-12-14T08:00:00Z", "2027-01-18T08:00:00Z")).toBe("sixWeeks");
  });

  it("describes the latest blanket against the first", () => {
    const view = blanketView(runs)!;
    expect(view.count).toBe(3);
    expect(view.first.id).toBe("a");
    expect(view.latest.id).toBe("c");
    expect(view.goldenCount).toBeGreaterThan(0);
    expect(view.someHarder).toBe(false);
  });

  it("has no comparison with one blanket, and no view with none", () => {
    const view = blanketView([runs[1]])!;
    expect(view.count).toBe(1);
    expect(view.goldenCount).toBe(0);
    expect(view.changedMost).toBeNull();
    expect(blanketView([])).toBeNull();
  });
});
