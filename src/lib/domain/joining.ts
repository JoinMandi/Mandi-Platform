/**
 * Joining after the paywall (Stage 5: TP21, TP34, TP35, TP30, TP36, TP37b).
 * The rules for the three joining steps, where each choice leads, the C5
 * channels, her cellphone and the runs she brings from her device. Pure: no
 * I/O, no React.
 */
import { sanitiseAnswers } from "@/lib/domain/results";

// ── What matters most (TP34) ──────────────────────────────────────

/** Stored as research.visitors.paid_reason. */
export const PAID_REASONS = ["doctor", "diary", "learn"] as const;
export type PaidReason = (typeof PAID_REASONS)[number];

export function isPaidReason(value: unknown): value is PaidReason {
  return typeof value === "string" && (PAID_REASONS as readonly string[]).includes(value);
}

/** Today's diary, and the first Menopause 101 lesson. */
export const DIARY_PATH = "/my-journey/diary";
export const LESSON_ONE_PATH = "/my-journey/learn#lesson-1";
export const SHARE_PATH = "/join/share";
export const NEXT_MONTHS_PATH = "/join/next-months";

/**
 * Where she goes once the three joining steps are done. The doctor path asks
 * C3 (share my summary) before matching; the others go straight to what she
 * chose. No reason (she skipped ahead) lands on her home.
 */
export function pathAfterJoining(reason: PaidReason | null): string {
  switch (reason) {
    case "doctor":
      return SHARE_PATH;
    case "diary":
      return DIARY_PATH;
    case "learn":
      return LESSON_ONE_PATH;
    default:
      return "/my-journey";
  }
}

/** The step counter across account, what matters most and follow-up contact. */
export const JOINING_STEPS = { account: 1, whatMatters: 2, followUp: 3 } as const;
export const JOINING_STEP_COUNT = 3;

// ── Language ──────────────────────────────────────────────────────

/** After the paywall, Mandi is in English and Afrikaans only. */
export type JoiningLanguage = "en" | "af";

export function joiningLanguage(lang: string | null | undefined): JoiningLanguage {
  return (lang ?? "").slice(0, 2).toLowerCase() === "af" ? "af" : "en";
}

// ── Follow-up contact (TP35, C5) ──────────────────────────────────

/** How she may be contacted. Never by phone call. */
export const CONTACT_CHANNELS = ["email", "whatsapp"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

/**
 * A South African cellphone in E.164 (+27 and nine digits), or null when the
 * field is empty. `false` when she typed something that is not one.
 */
export function normaliseSaCellphone(raw: unknown): string | null | false {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (!/^[+(0-9][0-9 ()-]*$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  let national: string;
  if (digits.startsWith("27") && digits.length === 11) national = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 10) national = digits.slice(1);
  else return false;
  // Cellphone ranges start with 6, 7 or 8.
  if (!/^[678]/.test(national)) return false;
  return `+27${national}`;
}

export type FollowUpChoice =
  | { ok: true; channels: ContactChannel[]; phone: string | null }
  | { ok: false; error: "phone" | "whatsappPhone" };

/**
 * Her C5 choices: the check-in tick is email, the WhatsApp tick needs a
 * cellphone. The phone is kept only when she gave a valid one.
 */
export function followUpChoice(input: {
  checkIns: boolean;
  whatsapp: boolean;
  phone: unknown;
}): FollowUpChoice {
  const phone = normaliseSaCellphone(input.phone);
  if (phone === false) return { ok: false, error: "phone" };
  if (input.whatsapp && !phone) return { ok: false, error: "whatsappPhone" };
  const channels: ContactChannel[] = [];
  if (input.checkIns) channels.push("email");
  if (input.whatsapp) channels.push("whatsapp");
  return { ok: true, channels, phone };
}

// ── Runs kept on her device (TP21) ────────────────────────────────

export interface DeviceRun {
  answers: Record<number, unknown>;
  /** When she finished, if the device kept it (ISO). */
  completedAt: string | null;
}

/** A device carries her latest run and the one before it. */
export const MAX_DEVICE_RUNS = 5;

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  // Never in the future.
  return at.getTime() > Date.now() + 60_000 ? null : at.toISOString();
}

/**
 * The finished runs a device sends when she creates her account, checked
 * against the questionnaire. Anything that isn't a run is dropped, and the
 * same answers sent twice count once.
 */
export function deviceRuns(raw: unknown): DeviceRun[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const runs: DeviceRun[] = [];
  for (const item of raw.slice(0, MAX_DEVICE_RUNS)) {
    if (!item || typeof item !== "object") continue;
    const answers = sanitiseAnswers((item as { answers?: unknown }).answers);
    if (!answers) continue;
    const key = canonicalAnswers(answers);
    if (seen.has(key)) continue;
    seen.add(key);
    runs.push({ answers, completedAt: isoOrNull((item as { completedAt?: unknown }).completedAt) });
  }
  return runs;
}

/** The answers as one stable string (keys in order), to recognise a run again. */
export function canonicalAnswers(answers: Record<number, unknown>): string {
  const keys = Object.keys(answers)
    .map(Number)
    .sort((a, b) => a - b);
  return JSON.stringify(keys.map((k) => [k, answers[k]]));
}

// ── Meet Hermi (TP37b) ────────────────────────────────────────────

/**
 * Hermi's WhatsApp number from the server setting, in E.164, or null when it
 * is unset or not a number: then nothing about WhatsApp is shown.
 */
export function whatsAppNumber(setting: string | undefined): string | null {
  if (!setting) return null;
  const trimmed = setting.trim();
  if (!/^\+?[0-9][0-9 ()-]{6,19}$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) return `+27${digits.slice(1)}`;
  if (digits.startsWith("27") && digits.length === 11) return `+${digits}`;
  return null;
}

/** A wa.me link that opens a chat with her first message typed in. */
export function whatsAppLink(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}
