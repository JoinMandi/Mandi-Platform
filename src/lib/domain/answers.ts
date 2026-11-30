/**
 * Her answers as she saw them: the option text she chose, in her language,
 * never the stored code ("still-regular", "B", "not-sure"). Plus the sensible
 * ranges for height (Q2) and weight (Q3). Pure, no I/O.
 */
import type { Translate } from "./locale-text";
import { questions, type Question } from "./questions";

const NA = "__na__";
/** Scale answer 3; the same as EXTREMELY in ./results (kept here to avoid an import cycle). */
const EXTREMELY = 3;
const SCALE_TYPES = new Set<Question["type"]>(["scale", "scale-optional"]);

/** yes-no and yes-no-notsure options, as the questionnaire shows them. */
const YES_NO_KEYS: Record<string, string> = {
  yes: "questionnaire.yes",
  no: "questionnaire.no",
  "not-sure": "questionnaire.notSure",
};

function choiceText(q: Question, value: string, t: Translate): string {
  const option = q.options?.find((o) => o.value === value);
  if (option) return t(`questionnaire.${option.labelKey}`);
  if ((q.type === "yes-no" || q.type === "yes-no-notsure") && YES_NO_KEYS[value]) {
    return t(YES_NO_KEYS[value]);
  }
  return "—";
}

/** One answer as text in her language; "—" when there is none. */
export function answerText(q: Question, value: unknown, t: Translate): string {
  if (value === undefined || value === null || value === "") return "—";
  if (value === NA) return t("questionnaire.notApplicable");
  if (SCALE_TYPES.has(q.type)) {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 3
      ? t(`questionnaire.scale.${value}`)
      : "—";
  }
  if (q.type === "measurement") {
    if (!value || typeof value !== "object") return "—";
    const m = value as { value?: unknown; unit?: unknown };
    const unit = q.units?.find((u) => u.value === m.unit);
    return typeof m.value === "number" && unit ? `${m.value} ${t(unit.labelKey)}` : "—";
  }
  if (q.type === "number") return typeof value === "number" ? String(value) : "—";
  if (Array.isArray(value)) {
    const parts = value.filter((v): v is string => typeof v === "string").map((v) => choiceText(q, v, t));
    return parts.length > 0 ? parts.join(", ") : "—";
  }
  return typeof value === "string" ? choiceText(q, value, t) : "—";
}

/** Every scale question she answered "extremely", in question order. */
export function extremelyAnswers(answers: Record<number, unknown>): Question[] {
  return questions.filter((q) => SCALE_TYPES.has(q.type) && answers[q.id] === EXTREMELY);
}

/** Sensible ranges, in centimetres and kilograms. */
export const HEIGHT_CM = { min: 120, max: 210 };
export const WEIGHT_KG = { min: 30, max: 250 };

const TO_METRIC: Record<string, number> = { cm: 1, ftin: 30.48, kg: 1, lbs: 0.45359237 };

/**
 * True when a Q2 height or Q3 weight is within its sensible range (in any of
 * the question's units). Other questions are always in range.
 */
export function measurementInRange(questionId: number, value: unknown): boolean {
  const range = questionId === 2 ? HEIGHT_CM : questionId === 3 ? WEIGHT_KG : null;
  if (!range) return true;
  if (!value || typeof value !== "object") return false;
  const m = value as { value?: unknown; unit?: unknown };
  const factor = typeof m.unit === "string" ? TO_METRIC[m.unit] : undefined;
  if (typeof m.value !== "number" || !Number.isFinite(m.value) || !factor) return false;
  const metric = m.value * factor;
  // A small allowance so a converted 210 cm (6.89 ft) still counts.
  return metric >= range.min - 0.5 && metric <= range.max + 0.5;
}

type MeasurementAnswer = { value: number; unit: string };

export function isMeasurement(v: unknown): v is MeasurementAnswer {
  return !!v && typeof v === "object" && "value" in v && "unit" in v;
}

/** True when `v` counts as an answer to `q` (the questionnaire's Next rule). */
export function isAnsweredFor(q: Question, v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (q.type === "measurement") return isMeasurement(v) && v.value > 0 && measurementInRange(q.id, v);
  if (q.type === "multi-select") return Array.isArray(v) && v.length > 0;
  if (q.type === "scale-optional") return typeof v === "number" || v === NA;
  if (q.type === "scale") return typeof v === "number";
  if (q.type === "number") return typeof v === "number" && v > 0;
  return true;
}
