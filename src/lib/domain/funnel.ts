/**
 * The weekly funnel and H1 (TP70, TP70b). Pure: no I/O, no React.
 *
 * Weeks run Monday to Sunday in South African time (UTC+2, no daylight
 * saving). Any figure from fewer than 5 women shows as "fewer than 5", and so
 * does a percentage whose base or part is fewer than 5 women.
 */
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

export const SMALL = 5;
export const FEWER_THAN_5 = "fewer than 5";

/** Completed questionnaires the pilot aims for. */
export const COMPLETED_TARGET_LOW = 800;
export const COMPLETED_TARGET_HIGH = 1000;

/** H1 counts a payment within this many days of first seeing the paywall. */
export const H1_WINDOW_DAYS = 30;
/** H1 passes at 12% or more and fails under 5% (shown in the header). */
export const H1_PASS = 0.12;
export const H1_FAIL = 0.05;

const DAY = 86_400_000;
const SAST_OFFSET = 2 * 3_600_000;

// ── Showing a number ──────────────────────────────────────────────

const NUMBER = new Intl.NumberFormat("en-GB");

/** A count of women: the number, or "fewer than 5". */
export function shown(n: number): string {
  return n < SMALL ? FEWER_THAN_5 : NUMBER.format(n);
}

/**
 * A percentage of `base` women, or "fewer than 5" when either the base or the
 * part is fewer than 5 women: "7.1% of 28" would give away that 2 paid.
 */
export function percent(part: number, base: number, decimals = 0): string {
  if (base < SMALL || part < SMALL) return FEWER_THAN_5;
  return `${((part / base) * 100).toFixed(decimals)}%`;
}

/** Bar width as a share of the largest value; hidden (0) when the figure is. */
export function barShare(n: number, max: number): number {
  return n < SMALL || max <= 0 ? 0 : Math.min(1, n / max);
}

// ── Weeks ─────────────────────────────────────────────────────────

/** A week, by its Monday as an ISO date ("2026-12-14"). */
export type WeekStart = string;

function sastDate(at: Date): string {
  return new Date(at.getTime() + SAST_OFFSET).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** The Monday (SAST) of the week `at` falls in. */
export function weekOf(at: Date): WeekStart {
  const date = sastDate(at);
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}

/** The week's start (inclusive) and end (exclusive) as instants. */
export function weekBounds(week: WeekStart): { start: Date; end: Date } {
  const start = new Date(Date.parse(`${week}T00:00:00Z`) - SAST_OFFSET);
  return { start, end: new Date(start.getTime() + 7 * DAY) };
}

/** A `?week=` value if it is a Monday, else the current week. */
export function parseWeek(value: unknown, now: Date): WeekStart {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const at = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value && at.getUTCDay() === 1) {
      return value;
    }
  }
  return weekOf(now);
}

export function shiftWeek(week: WeekStart, by: number): WeekStart {
  return addDays(week, 7 * by);
}

const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_SHORT = MONTH_LONG.map((m) => m.slice(0, 3));

function dayMonth(iso: string): { day: number; month: number } {
  return { day: Number(iso.slice(8, 10)), month: Number(iso.slice(5, 7)) - 1 };
}

/** "14 to 20 December", or "28 December to 3 January" across a month. */
export function weekTitle(week: WeekStart): string {
  const a = dayMonth(week);
  const b = dayMonth(addDays(week, 6));
  return a.month === b.month
    ? `${a.day} to ${b.day} ${MONTH_LONG[b.month]}`
    : `${a.day} ${MONTH_LONG[a.month]} to ${b.day} ${MONTH_LONG[b.month]}`;
}

/** "14 to 20 Dec", or "28 Dec to 3 Jan": the H1 table's week. */
export function weekShort(week: WeekStart): string {
  const a = dayMonth(week);
  const b = dayMonth(addDays(week, 6));
  return a.month === b.month
    ? `${a.day} to ${b.day} ${MONTH_SHORT[b.month]}`
    : `${a.day} ${MONTH_SHORT[a.month]} to ${b.day} ${MONTH_SHORT[b.month]}`;
}

/** "19 Jan". */
export function shortDate(iso: string): string {
  const d = dayMonth(iso);
  return `${d.day} ${MONTH_SHORT[d.month]}`;
}

// ── Sources ───────────────────────────────────────────────────────

/** The kykNET broadcast nights (Mondays). A kykNET arrival counts for the latest night on or before the day she arrived. */
export const KYKNET_NIGHTS = ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"] as const;

export type SourceRow = { key: string; label: string };

export const SOURCE_ROWS: readonly SourceRow[] = [
  ...KYKNET_NIGHTS.map((n) => ({ key: `kyknet:${n}`, label: `kykNET ${shortDate(n)}` })),
  { key: "fb", label: "Meta" },
  { key: "rooirose", label: "Rooi Rose" },
  { key: "share", label: "Shared by a friend" },
  { key: "direct", label: "Direct" },
];

/** A kykNET arrival before the first broadcast (a preview, a test): its own row, shown only if there is one. */
export const KYKNET_EARLY: SourceRow = { key: "kyknet:early", label: `kykNET, before ${shortDate(KYKNET_NIGHTS[0])}` };

export function sourceKey(source: Source | null, arrivedAt: Date): string {
  if (source !== "kyknet") return source ?? "direct";
  const day = sastDate(arrivedAt);
  const night = [...KYKNET_NIGHTS].reverse().find((n) => n <= day);
  return night ? `kyknet:${night}` : KYKNET_EARLY.key;
}

// ── The week's funnel ─────────────────────────────────────────────

/** One woman who completed a questionnaire in the week. */
export interface CompletedWoman {
  source: Source | null;
  arrivedAt: Date;
  language: string | null;
}

export interface CountRow {
  label: string;
  n: number;
}

export function completedBySource(women: readonly CompletedWoman[]): CountRow[] {
  const counts = new Map<string, number>();
  for (const w of women) {
    const key = sourceKey(w.source, w.arrivedAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rows = SOURCE_ROWS.map((r) => ({ label: r.label, n: counts.get(r.key) ?? 0 }));
  const early = counts.get(KYKNET_EARLY.key);
  if (early) rows.unshift({ label: KYKNET_EARLY.label, n: early });
  return rows;
}

const LANGUAGE_ROWS: ReadonlyArray<[string, string]> = [
  ["en", "English"],
  ["af", "Afrikaans"],
  ["zu", "isiZulu"],
  ["xh", "isiXhosa"],
];

/** English and Afrikaans always; isiZulu and isiXhosa only if someone completed in them. */
export function completedByLanguage(women: readonly CompletedWoman[]): CountRow[] {
  const counts = new Map<string, number>();
  for (const w of women) {
    const lang = LANGUAGE_ROWS.some(([code]) => code === w.language) ? w.language! : "en";
    counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return LANGUAGE_ROWS.filter(([code]) => code === "en" || code === "af" || counts.has(code)).map(([code, label]) => ({
    label,
    n: counts.get(code) ?? 0,
  }));
}

export const REASON_ROWS: ReadonlyArray<[PaidReason, string]> = [
  ["doctor", "See a doctor"],
  ["diary", "Daily diary"],
  ["learn", "Menopause 101"],
];

/** A woman who paid in the week, for "matched within 48 hours". */
export interface PaidForMatching {
  paidAt: Date;
  matchedAt: Date | null;
}

/**
 * Of the women who paid in the week and went on to the doctor path: how many
 * were matched within 48 hours. Someone still inside her 48 hours and not yet
 * matched is left out: she has not missed it.
 */
export function matchedWithin48h(women: readonly PaidForMatching[], now: Date): { base: number; within: number } {
  let base = 0;
  let within = 0;
  for (const w of women) {
    const limit = w.paidAt.getTime() + 48 * 3_600_000;
    if (w.matchedAt && w.matchedAt.getTime() <= limit) {
      base++;
      within++;
    } else if (w.matchedAt || now.getTime() > limit) {
      base++;
    }
  }
  return { base, within };
}

// ── H1 ────────────────────────────────────────────────────────────

/** One woman who saw the paywall: when first, and when she first paid (if she did). */
export interface PaywallWoman {
  group: PriceGroup;
  firstSeen: Date;
  firstPaid: Date | null;
}

export interface H1Cell {
  saw: number;
  paid: number;
}

export interface H1Week {
  week: WeekStart;
  /** The last day she can pay and still count: 30 days after the week's Sunday. */
  closesOn: string;
  closed: boolean;
  groups: Record<PriceGroup, H1Cell>;
}

export interface H1Table {
  weeks: H1Week[];
  /** All closed weeks together; open weeks are left out. */
  closedTotal: Record<PriceGroup, H1Cell>;
}

function emptyGroups(): Record<PriceGroup, H1Cell> {
  return { A: { saw: 0, paid: 0 }, B: { saw: 0, paid: 0 } };
}

export function h1Table(women: readonly PaywallWoman[], now: Date): H1Table {
  const byWeek = new Map<WeekStart, Record<PriceGroup, H1Cell>>();
  for (const w of women) {
    const week = weekOf(w.firstSeen);
    const groups = byWeek.get(week) ?? emptyGroups();
    groups[w.group].saw++;
    if (w.firstPaid && w.firstPaid.getTime() - w.firstSeen.getTime() <= H1_WINDOW_DAYS * DAY) {
      groups[w.group].paid++;
    }
    byWeek.set(week, groups);
  }

  const closedTotal = emptyGroups();
  const weeks = Array.from(byWeek.keys()).sort().map((week) => {
    const closesOn = addDays(week, 6 + H1_WINDOW_DAYS);
    // Open until the end of that day, South African time.
    const closed = now.getTime() >= weekBounds(week).end.getTime() + H1_WINDOW_DAYS * DAY;
    const groups = byWeek.get(week)!;
    if (closed) {
      for (const g of ["A", "B"] as const) {
        closedTotal[g].saw += groups[g].saw;
        closedTotal[g].paid += groups[g].paid;
      }
    }
    return { week, closesOn, closed, groups };
  });
  return { weeks, closedTotal };
}
