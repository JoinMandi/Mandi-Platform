import { describe, expect, it } from "vitest";
import {
  EXTRA_QUESTION_IDS,
  EXTRA_QUESTIONS,
  extraQuestionsFor,
  extraQuestionsOn,
  sanitiseExtraAnswers,
  sanitiseExtraChoice,
} from "./extra-questions";

describe("extra history questions", () => {
  it("starts with the seven from the spec, every id in the content list once", () => {
    expect(EXTRA_QUESTIONS.map((q) => q.id)).toEqual([...EXTRA_QUESTION_IDS]);
    expect(EXTRA_QUESTIONS).toHaveLength(7);
  });

  it("is off unless the flag is exactly true", () => {
    expect(extraQuestionsOn(undefined)).toBe(false);
    expect(extraQuestionsOn("1")).toBe(false);
    expect(extraQuestionsOn("true")).toBe(true);
  });

  it("keeps a doctor's known choices in list order", () => {
    expect(sanitiseExtraChoice(["blood_pressure", "smoking", "nope"])).toEqual(["smoking", "blood_pressure"]);
    expect(extraQuestionsFor(["blood_pressure", "migraine_aura"]).map((q) => q.id)).toEqual(["migraine_aura", "blood_pressure"]);
  });

  it("keeps only answers to her doctor's questions, cleaned", () => {
    const raw = {
      womb_ovaries_removed: { choice: "yes", detail: "  2019  " },
      smoking: { choice: "maybe" },
      blood_pressure: { choice: "yes", detail: "130/85" },
      liver_disease: { choice: "no" },
    };
    expect(sanitiseExtraAnswers(raw, ["womb_ovaries_removed", "smoking", "blood_pressure"])).toEqual({
      womb_ovaries_removed: { choice: "yes", detail: "2019" },
      blood_pressure: { detail: "130/85" },
    });
    expect(sanitiseExtraAnswers(raw, [])).toEqual({});
  });
});
