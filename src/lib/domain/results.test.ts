import { describe, expect, it } from "vitest";
import { questions } from "./questions";
import {
  articlePath,
  articleQuestionId,
  extremeSymptoms,
  hardestAreas,
  sanitiseAnswers,
  symptomName,
} from "./results";

/** Every scale question at `value`, plus overrides. */
function answersAt(value: number, overrides: Record<number, unknown> = {}): Record<number, unknown> {
  const out: Record<number, unknown> = {};
  for (const q of questions) if (q.type === "scale") out[q.id] = value;
  return { ...out, ...overrides };
}

describe("hardest areas and extreme symptoms", () => {
  it("lists only her three hardest areas, highest first", () => {
    const answers = answersAt(0, { 18: 3, 19: 3, 20: 3, 6: 3, 7: 2, 36: 1 });
    const areas = hardestAreas(answers).map((d) => d.domain);
    expect(areas).toEqual(["mind-cognition", "nervous-system", "urogenital"]);
  });

  it("leaves out areas she scored nothing in", () => {
    expect(hardestAreas(answersAt(0, { 18: 1 })).map((d) => d.domain)).toEqual(["nervous-system"]);
  });

  it("one article per symptom she answered extremely, in that area only", () => {
    const answers = answersAt(0, { 18: 3, 19: 2, 20: 3, 6: 3 });
    expect(extremeSymptoms(answers, "nervous-system").map((q) => q.id)).toEqual([18, 20]);
    expect(extremeSymptoms(answers, "mind-cognition").map((q) => q.id)).toEqual([6]);
    expect(extremeSymptoms(answers, "body")).toEqual([]);
  });

  it("never links an article for Q17", () => {
    expect(extremeSymptoms(answersAt(0, { 17: 3, 10: 3 }), "mood").map((q) => q.id)).toEqual([10]);
    expect(articleQuestionId("q17")).toBeNull();
  });

  it("article paths round-trip, and only for scale questions", () => {
    expect(articlePath(18)).toBe("/articles/q18");
    expect(articleQuestionId("q18")).toBe(18);
    expect(articleQuestionId("q45")).toBe(45);
    expect(articleQuestionId("q1")).toBeNull();
    expect(articleQuestionId("q99")).toBeNull();
    expect(articleQuestionId("18")).toBeNull();
    expect(articleQuestionId("q18/../x")).toBeNull();
  });

  it("uses the symptom's short name for the placeholder title", () => {
    expect(symptomName("Hot flushes, sudden waves of heat through your body")).toBe("Hot flushes");
    expect(symptomName("Painful sex")).toBe("Painful sex");
  });
});

describe("sanitiseAnswers", () => {
  it("keeps valid answers and drops what doesn't fit a question", () => {
    const out = sanitiseAnswers({
      "1": 52,
      "2": { value: 165, unit: "cm" },
      "4": "becoming-irregular",
      "6": 3,
      "7": 7,
      "8": "3",
      "45": "__na__",
      "49": "A",
      "54": ["cancer", "made-up"],
      "99": 3,
      "10": "<script>",
    });
    expect(out).toEqual({
      1: 52,
      2: { value: 165, unit: "cm" },
      4: "becoming-irregular",
      6: 3,
      45: "__na__",
      49: "A",
      54: ["cancer"],
    });
  });

  it("refuses nothing usable: no object, or no scale answer at all", () => {
    expect(sanitiseAnswers(null)).toBeNull();
    expect(sanitiseAnswers([3, 3])).toBeNull();
    expect(sanitiseAnswers("{}")).toBeNull();
    expect(sanitiseAnswers({ "1": 50 })).toBeNull();
  });
});
