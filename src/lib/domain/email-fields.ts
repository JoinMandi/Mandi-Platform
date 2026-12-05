/**
 * Email template fields. Pure: no I/O.
 *
 * A template may take a few named fields (her doctor's name and town, dates,
 * times, links, a fee range). Each template has its own allowlist, and every
 * field has a strict format, so a score, symptom, answer or medicine has no
 * way into an email:
 *
 * - an unknown key is refused, and so is a missing required one;
 * - names and towns are letters only (no digits, so no score fits);
 * - dates, times, months, rands and phone numbers are fixed patterns;
 * - links stay on our own host (or Calendly), carry no email address and no
 *   query string beyond an opaque token and a language;
 * - every value is also checked against health words in English and
 *   Afrikaans, and free text against number patterns that look like a score.
 *
 * Refusals name the field and the reason, never the value, so they are safe to
 * show or log. The values themselves must never be logged.
 */

export const FIELD_KINDS = [
  "name",
  "town",
  "languages",
  "text",
  "date",
  "time",
  "month",
  "rand",
  "phone",
  "url",
  // The payment alert to the team only (never to her): a Paystack reference,
  // a payment inbox row id, and which of the three alerts it is.
  "paymentRef",
  "inboxId",
  "alertCase",
  "pilot",
  "flag",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export interface FieldSpec {
  kind: FieldKind;
  required: boolean;
}

export type EmailParams = Readonly<Record<string, string>>;

export type FieldIssueReason = "unknown" | "missing" | "type" | "format" | "health" | "address" | "link";

export interface FieldIssue {
  /** The field's name, or "(unknown)" for a key the template does not take. */
  field: string;
  reason: FieldIssueReason;
}

export class EmailParamsError extends Error {
  readonly issues: FieldIssue[];
  constructor(issues: FieldIssue[]) {
    // No values and no unknown key names: the message is safe to log.
    super(`Email fields refused: ${issues.map((i) => `${i.field} (${i.reason})`).join(", ")}`);
    this.name = "EmailParamsError";
    this.issues = issues;
  }
}

/** Hosts a link may point to, besides the app's own. */
export const EXTRA_LINK_HOSTS = ["calendly.com"] as const;

/** The only query keys a link may carry. */
const LINK_QUERY_KEYS = new Set(["token", "lang"]);
const TOKEN = /^[A-Za-z0-9_-]{8,200}$/;
const LANG = /^(en|af|zu|xh)$/;

const MAX_TEXT = 320;
const MAX_URL = 500;

const DOCTOR_LANGUAGE_NAMES = new Set([
  "English",
  "isiZulu",
  "isiXhosa",
  "Afrikaans",
  "Sepedi",
  "Setswana",
  "Sesotho",
  "Xitsonga",
  "siSwati",
  "Tshivenda",
  "isiNdebele",
  "South African Sign Language",
]);

/**
 * Words that would mean her health had reached a field: scores, symptoms,
 * answers, medicines, in English and Afrikaans. Matched as whole words, case
 * insensitive, on every value. "menopause" itself is not here: it is in the
 * board's own copy ("trained in menopause care").
 */
const HEALTH_WORDS = [
  // scores and answers
  "score", "scores", "scored", "scoring", "menoscore", "points", "point", "result", "results",
  "answer", "answers", "answered", "band", "mild", "moderate", "severe", "significant",
  "telling", "tellings", "punte", "punt", "uitslag", "uitslae", "antwoord", "antwoorde", "geantwoord",
  "matig", "ernstig",
  // symptoms
  "symptom", "symptoms", "flush", "flushes", "flushing", "flash", "flashes", "sweats", "sweating",
  "insomnia", "sleep", "sleepless", "mood", "moods", "anxiety", "anxious", "depression", "depressed",
  "panic", "fatigue", "tired", "brain", "fog", "libido", "vaginal", "dryness", "bladder", "bleeding",
  "period", "periods", "joint", "joints", "pain", "headache", "headaches", "migraine", "palpitations",
  "simptoom", "simptome", "gloed", "gloede", "nagsweet", "slaap", "slapeloosheid", "bui", "buie",
  "angs", "depressie", "moegheid", "breinmis", "pyn", "hoofpyn", "gewrig", "gewrigte", "blaas",
  // medicines and treatment
  "medicine", "medicines", "medication", "medications", "meds", "tablet", "tablets", "pill", "pills",
  "capsule", "capsules", "dose", "doses", "dosage", "mg", "mcg", "patch", "patches", "gel", "cream",
  "prescription", "prescribed", "prescribe", "hrt", "mht", "hormone", "hormones", "oestrogen",
  "estrogen", "estradiol", "oestradiol", "progesterone", "progestogen", "testosterone", "tibolone",
  "gabapentin", "ssri", "snri", "antidepressant", "antidepressants", "treatment", "therapy",
  "medisyne", "medikasie", "pil", "pille", "tablette", "dosis", "voorskrif", "hormoon", "hormone",
  "estrogeen", "behandeling", "terapie",
  // diagnosis
  "diagnosis", "diagnosed", "diagnose", "condition", "diagnoseer", "toestand",
];
const HEALTH = new Set(HEALTH_WORDS);

/** Number shapes that look like a score: "64/100", "64 %", "64 points", "Q17". */
const SCORE_SHAPES = [/\d\s*\/\s*\d/, /\d\s*%/, /\d\s*(points?|punte|out of|uit)\b/i, /\bq\s*\d+\b/i];

function words(value: string): string[] {
  return value.toLowerCase().split(/[^a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F]+/).filter(Boolean);
}

/** True if any word of the value is a health word. */
export function looksLikeHealth(value: string): boolean {
  return words(value).some((w) => HEALTH.has(w));
}

function hasAddress(value: string): boolean {
  return value.includes("@") || /%40/i.test(value);
}

/** Letters (Latin, with accents), spaces, apostrophes, full stops and hyphens. No digits. */
const NAME = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F' .-]{0,59}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const RAND = /^\d{1,5}$/;
const PHONE = /^\+27\d{9}$/;
/** Paystack's references and ours (mandi-<uuid>): letters, digits and . _ = - only. */
const PAYMENT_REF = /^[A-Za-z0-9][A-Za-z0-9._=-]{0,99}$/;
const INBOX_ID = /^[1-9]\d{0,15}$/;
export const PAYMENT_ALERT_CASES = ["failed", "no_visitor", "gave_up"] as const;
export type PaymentAlertCase = (typeof PAYMENT_ALERT_CASES)[number];
const PILOT = /^P-\d{4}$/;

function validDate(value: string): boolean {
  const m = DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function checkLink(value: string, origin: string): FieldIssueReason | null {
  if (value.length > MAX_URL) return "format";
  let url: URL;
  let app: URL;
  try {
    url = new URL(value);
    app = new URL(origin);
  } catch {
    return "format";
  }
  if (url.username || url.password || url.hash) return "link";
  const own = url.host === app.host && url.protocol === app.protocol;
  const extra =
    url.protocol === "https:" &&
    !url.port &&
    EXTRA_LINK_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  if (!own && !extra) return "link";
  let badQuery = false;
  url.searchParams.forEach((val, key) => {
    if (!LINK_QUERY_KEYS.has(key)) badQuery = true;
    else if (key === "token" && !TOKEN.test(val)) badQuery = true;
    else if (key === "lang" && !LANG.test(val)) badQuery = true;
  });
  if (badQuery) return "link";
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return "format";
  }
  if (!/^[A-Za-z0-9/_.~-]*$/.test(path)) return "link";
  if (looksLikeHealth(path.replace(/[-_.~/]/g, " "))) return "health";
  return null;
}

function checkValue(kind: FieldKind, value: string, origin: string): FieldIssueReason | null {
  if (hasAddress(value)) return "address";
  switch (kind) {
    case "name":
    case "town":
      if (!NAME.test(value)) return "format";
      break;
    case "languages": {
      const parts = value.split(",").map((s) => s.trim());
      if (parts.length === 0 || parts.length > 6 || parts.some((p) => !DOCTOR_LANGUAGE_NAMES.has(p))) return "format";
      break;
    }
    case "text":
      if (value.trim().length === 0 || value.length > MAX_TEXT) return "format";
      if (/[<>{}[\]\\]|https?:|www\./i.test(value)) return "format";
      if (SCORE_SHAPES.some((re) => re.test(value))) return "health";
      break;
    case "date":
      if (!validDate(value)) return "format";
      break;
    case "time":
      if (!TIME.test(value)) return "format";
      break;
    case "month":
      if (!MONTH.test(value)) return "format";
      break;
    case "rand":
      if (!RAND.test(value) || Number(value) > 20000) return "format";
      break;
    case "phone":
      if (!PHONE.test(value)) return "format";
      break;
    case "url":
      return checkLink(value, origin);
    case "paymentRef":
      if (!PAYMENT_REF.test(value)) return "format";
      break;
    case "inboxId":
      if (!INBOX_ID.test(value)) return "format";
      break;
    case "alertCase":
      if (!(PAYMENT_ALERT_CASES as readonly string[]).includes(value)) return "format";
      break;
    case "pilot":
      if (!PILOT.test(value)) return "format";
      break;
    case "flag":
      if (value !== "yes" && value !== "no") return "format";
      break;
  }
  if (looksLikeHealth(value)) return "health";
  return null;
}

export interface FieldCheck {
  /** The app's own origin (APP_URL): links may point here or to Calendly. */
  origin: string;
}

/**
 * Checks `params` against a template's allowlist. Returns the issues found;
 * an empty list means the params are safe to store and render.
 */
export function fieldIssues(
  spec: Readonly<Record<string, FieldSpec>>,
  params: unknown,
  check: FieldCheck,
): FieldIssue[] {
  if (params === null || params === undefined) params = {};
  if (typeof params !== "object" || Array.isArray(params)) return [{ field: "(params)", reason: "type" }];
  const issues: FieldIssue[] = [];
  const given = params as Record<string, unknown>;
  for (const key of Object.keys(given)) {
    if (!Object.prototype.hasOwnProperty.call(spec, key)) issues.push({ field: "(unknown)", reason: "unknown" });
  }
  for (const [field, s] of Object.entries(spec)) {
    const value = Object.prototype.hasOwnProperty.call(given, field) ? given[field] : undefined;
    if (value === undefined || value === "") {
      if (s.required) issues.push({ field, reason: "missing" });
      continue;
    }
    if (typeof value !== "string") {
      issues.push({ field, reason: "type" });
      continue;
    }
    const reason = checkValue(s.kind, value, check.origin);
    if (reason) issues.push({ field, reason });
  }
  return issues;
}

/** As `fieldIssues`, but throws `EmailParamsError` and returns clean params (empty strings dropped). */
export function assertFields(
  spec: Readonly<Record<string, FieldSpec>>,
  params: unknown,
  check: FieldCheck,
): EmailParams {
  const issues = fieldIssues(spec, params, check);
  if (issues.length > 0) throw new EmailParamsError(issues);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries((params ?? {}) as Record<string, string>)) if (v !== "") out[k] = v;
  return out;
}

// ── Formatting (dates in her language) ──────────────────────────

type Written = "en" | "af";

const WEEKDAYS: Record<Written, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  af: ["Sondag", "Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrydag", "Saterdag"],
};

const MONTHS: Record<Written, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  af: ["Januarie", "Februarie", "Maart", "April", "Mei", "Junie", "Julie", "Augustus", "September", "Oktober", "November", "Desember"],
};

function utc(iso: string): Date {
  const m = DATE.exec(iso);
  if (!m) throw new Error("Not an ISO date");
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** "Thursday 18 February" / "Donderdag 18 Februarie". */
export function dayAndDate(lang: Written, iso: string): string {
  const d = utc(iso);
  return `${WEEKDAYS[lang][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** "Thu 7 Jan" / "Do 7 Jan": the new appointment email's subject. */
export function shortDayAndDate(lang: Written, iso: string): string {
  const d = utc(iso);
  return `${WEEKDAYS[lang][d.getUTCDay()].slice(0, lang === "af" ? 2 : 3)} ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()].slice(0, 3)}`;
}

/** "Thursday", or with `offsetDays` another day relative to it. */
export function weekday(lang: Written, iso: string, offsetDays = 0): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return WEEKDAYS[lang][d.getUTCDay()];
}

/** "December" from a date. */
export function monthName(lang: Written, iso: string): string {
  return MONTHS[lang][utc(iso).getUTCMonth()];
}

/** "May 2027" from "2027-05". */
export function monthAndYear(lang: Written, ym: string): string {
  const m = MONTH.exec(ym);
  if (!m) throw new Error("Not a year and month");
  return `${MONTHS[lang][Number(m[2]) - 1]} ${m[1]}`;
}

/** "+27 82 123 4567" from "+27821234567". */
export function phoneForDisplay(e164: string): string {
  const n = e164.slice(3);
  return `+27 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
}

/** "English and Afrikaans"; "English, isiZulu and Afrikaans". */
export function listInEnglish(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
