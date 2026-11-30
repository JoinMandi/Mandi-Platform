import { describe, expect, it } from "vitest";
import en from "../../../public/locales/en/common.json";
import af from "../../../public/locales/af/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import { answerText, extremelyAnswers, measurementInRange } from "./answers";
import { lookupKey, translator } from "./locale-text";
import { questions } from "./questions";
import { sanitiseAnswers } from "./results";

const LOCALES = { en, af, zu, xh } as const;
const LANGS = ["en", "af", "zu", "xh"] as const;
const q = (id: number) => questions.find((x) => x.id === id)!;

describe("answerText", () => {
  it.each(LANGS)("in %s, every option shows its text, never its code", (lang) => {
    const t = translator(LOCALES[lang], en);
    const yesNo = { yes: "questionnaire.yes", no: "questionnaire.no", "not-sure": "questionnaire.notSure" };
    for (const question of questions) {
      const choices: [string, string][] = question.options
        ? question.options.map((o) => [o.value, `questionnaire.${o.labelKey}`])
        : question.type === "yes-no-notsure" || question.type === "yes-no"
          ? Object.entries(yesNo)
          : [];
      for (const [code, key] of choices) {
        const value = question.type === "multi-select" ? [code] : code;
        const text = answerText(question, value, t);
        expect(lookupKey(LOCALES[lang], key), `${lang} ${key}`).not.toBe("");
        expect(text, `Q${question.id} ${code}`).toBe(lookupKey(LOCALES[lang], key));
        expect(text).not.toBe(code);
      }
    }
  });

  it("shows the codes from the report as words", () => {
    const t = translator(en, en);
    expect(answerText(q(4), "still-regular", t)).toBe(en.questionnaire.q4.stillRegular);
    expect(answerText(q(5), "not-sure", t)).toBe("Not sure");
    expect(answerText(q(49), "B", t)).toBe(en.questionnaire.q49.b);
    expect(answerText(q(54), ["cancer", "not-sure"], t)).toBe(
      `${en.questionnaire.q54.cancer}, ${en.questionnaire.q54.notSure}`,
    );
    expect(answerText(q(56), "other", t)).toBe(en.questionnaire.q56.other);
  });

  it("shows scale ratings, not applicable and measurements in her language", () => {
    const t = translator(af, en);
    expect(answerText(q(6), 3, t)).toBe("Uiters");
    expect(answerText(q(6), 0, t)).toBe(af.questionnaire.scale["0"]);
    const optional = questions.find((x) => x.type === "scale-optional")!;
    expect(answerText(optional, "__na__", t)).toBe(af.questionnaire.notApplicable);
    expect(answerText(q(2), { value: 165, unit: "cm" }, t)).toBe(`165 ${af.units.cm}`);
    expect(answerText(q(1), 51, t)).toBe("51");
  });

  it("shows a dash for no answer or an unknown code", () => {
    const t = translator(en, en);
    expect(answerText(q(4), undefined, t)).toBe("—");
    expect(answerText(q(49), "Z", t)).toBe("—");
  });
});

describe("extremelyAnswers", () => {
  it("lists every scale question answered extremely, in order", () => {
    expect(extremelyAnswers({ 6: 3, 18: 3, 19: 2, 4: "still-regular" }).map((x) => x.id)).toEqual([6, 18]);
    expect(extremelyAnswers({ 6: 2 })).toEqual([]);
  });
});

describe("height and weight ranges", () => {
  it("accepts 120 to 210 cm and 30 to 250 kg", () => {
    expect(measurementInRange(2, { value: 120, unit: "cm" })).toBe(true);
    expect(measurementInRange(2, { value: 210, unit: "cm" })).toBe(true);
    expect(measurementInRange(2, { value: 119, unit: "cm" })).toBe(false);
    expect(measurementInRange(2, { value: 211, unit: "cm" })).toBe(false);
    expect(measurementInRange(2, { value: 16, unit: "cm" })).toBe(false);
    expect(measurementInRange(3, { value: 30, unit: "kg" })).toBe(true);
    expect(measurementInRange(3, { value: 250, unit: "kg" })).toBe(true);
    expect(measurementInRange(3, { value: 29, unit: "kg" })).toBe(false);
    expect(measurementInRange(3, { value: 251, unit: "kg" })).toBe(false);
  });

  it("checks feet and pounds against the same range", () => {
    expect(measurementInRange(2, { value: 5.4, unit: "ftin" })).toBe(true);
    expect(measurementInRange(2, { value: 7.5, unit: "ftin" })).toBe(false);
    expect(measurementInRange(3, { value: 150, unit: "lbs" })).toBe(true);
    expect(measurementInRange(3, { value: 600, unit: "lbs" })).toBe(false);
  });

  it("leaves other questions alone", () => {
    expect(measurementInRange(1, 51)).toBe(true);
  });

  it.each(LANGS)("has a kind message for height and weight in %s", (lang) => {
    for (const key of ["questionnaire.q2.range", "questionnaire.q3.range"]) {
      expect(lookupKey(LOCALES[lang], key), `${lang} ${key}`).toMatch(/120 .*210|30 .*250/);
    }
  });

  it("drops an out-of-range height or weight from emailed answers", () => {
    const clean = sanitiseAnswers({ 2: { value: 300, unit: "cm" }, 3: { value: 70, unit: "kg" }, 6: 1 });
    expect(clean).not.toBeNull();
    expect(clean![2]).toBeUndefined();
    expect(clean![3]).toEqual({ value: 70, unit: "kg" });
  });
});
