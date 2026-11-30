import { describe, expect, it } from "vitest";
import { hasSavedAnswers, mergeResumeAnswers, resumeIndex, startHref } from "./resume";

describe("mergeResumeAnswers", () => {
  it("keeps the device's answers over the server copy", () => {
    expect(mergeResumeAnswers({ "1": 2, "4": "irregular" }, { "4": "still-regular" })).toEqual({
      "1": 2,
      "4": "still-regular",
    });
  });

  it("keeps answers only on the device (not synced yet)", () => {
    expect(mergeResumeAnswers({ "1": 2 }, { "30": ["hot-flushes"] })).toEqual({ "1": 2, "30": ["hot-flushes"] });
  });

  it("fills gaps from the server when the device has none", () => {
    expect(mergeResumeAnswers({ "1": 2 }, null)).toEqual({ "1": 2 });
    expect(mergeResumeAnswers(null, { "1": 3 })).toEqual({ "1": 3 });
    expect(mergeResumeAnswers(undefined, undefined)).toEqual({});
  });
});

describe("hasSavedAnswers", () => {
  it("is true only with at least one answer", () => {
    expect(hasSavedAnswers({})).toBe(false);
    expect(hasSavedAnswers(null)).toBe(false);
    expect(hasSavedAnswers({ "1": 0 })).toBe(true);
  });
});

describe("startHref", () => {
  it("goes to the questionnaire once C1 is given and answers are saved", () => {
    expect(startHref({ hasC1: true, hasDeviceAnswers: true, hasServerRun: false })).toBe("/questionnaire");
    expect(startHref({ hasC1: true, hasDeviceAnswers: false, hasServerRun: true })).toBe("/questionnaire");
  });

  it("asks for consent without C1 or without saved answers", () => {
    expect(startHref({ hasC1: false, hasDeviceAnswers: true, hasServerRun: true })).toBe("/consent");
    expect(startHref({ hasC1: true, hasDeviceAnswers: false, hasServerRun: false })).toBe("/consent");
  });
});

describe("resumeIndex", () => {
  const fiveAnswered = {
    "1": 52,
    "2": { value: 165, unit: "cm" },
    "3": { value: 70, unit: "kg" },
    "4": "still-regular",
    "5": "no",
  };

  it("five answers saved with currentIndex 4 resumes at question 6", () => {
    // Saved at the section break: currentIndex 4 is Q5, already answered.
    const saved = { answers: fiveAnswered, currentIndex: 4 };
    const index = resumeIndex(saved.answers);
    expect(index).toBe(5);
    expect(index + 1).toBe(6); // TP15 "You were at question 6"
  });

  it("goes back to a gap before later answers", () => {
    const { "3": _skipped, ...rest } = fiveAnswered;
    expect(resumeIndex(rest)).toBe(2);
  });

  it("starts at the first question with nothing saved", () => {
    expect(resumeIndex({})).toBe(0);
  });
});
