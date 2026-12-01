/**
 * The weekly funnel (TP70) and H1 (TP70b, Gate 1). Pure: no I/O, no React.
 *
 * Weeks run Monday to Sunday, South African time (UTC+2, no daylight saving).
 * A week is named by its Monday, "2026-12-14".
 *
 * Any figure from fewer than 5 women shows as "fewer than 5". A percentage is
 * hidden when either of its two counts is under 5, because otherwise the
 * hidden count could be worked back out of it.
 */
import type { PaidReason } from "@/lib/domain/joining";
import type { PriceGroup } from "@/lib/domain/price-group";
import type { Source } from "@/lib/domain/source";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const SAST_OFFSET_MS = 2 * HOUR_MS;

/** H1 counts a payment within 30 days of first seeing the paywall. */
export const H1_WINDOW_DAYS = 30;
/** H1 passes at 12% or more and fails under 5%. */
export const H1_PASS = 0.12;
export const H1_FAIL = 0.05;
/** Completed questionnaires the pilot is working towards. */
export const COMPLETED_TARGET_LOW = 800;
export const COMPLETED_TARGET_HIGH = 1_000;
/** Matched within 48 hours of paying. */
export const MATCH_WINDOW_HOURS = 48;

/** The smallest number of women a figure may describe. */
export const MIN_WOMEN = 5;
export const FEWER_THAN_5 = "fewer than 5";

/** kykNET broadcast nights (SAST dates). A kykNET visitor counts towards the last night on or before her first visit. */
export const KYKNET_NIGHTS = ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"] as const;

// ── Weeks ─────────────────────────────────────────────────────────

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The SAST calendar date of an instant, "2026-12-14". */
export function sastDate(at: Date): string {
  return new Date(at.getTime() + SAST_OFFSET_MS).toISOString().slice(0, 10);
}

function utcMidnight(date: string): number {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error("not a date");
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addDays(date: string, days: number): string {
  return new Date(utcMidnight(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of the week an instant falls in (SAST). */
export function weekOf(at: Date): string {
  const date = sastDate(at);
  const dow = new Date(utcMidnight(date)).getUTCDay(); // 0 Sunday … 6 Saturday
  return addDays(date, -((dow + 6) % 7));
}

/** True for a real date that is a Monday. */
export function isWeekStart(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const t = utcMidnight(value);
  return new Date(t).toISOString().slice(0, 10) === value && new Date(t).getUTCDay() === 1;
}

/** The week asked for in ?week=, or this week. Never a week after this one. */
export function chooseWeek(param: unknown, now: Date): string {
  const current = weekOf(now);
  if (!isWeekStart(param)) return current;
  return param > current ? current : param;
}

export function previousWeek(week: string): string {
  return addDays(week, -7);
}

export function nextWeek(week: string): string {
  return addDays(week, 7);
}

/** The instants a week covers: [start, end). */
export function weekBounds(week: string): { start: Date; end: Date } {
  const start = utcMidnight(week) - SAST_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + 7 * DAY_MS) };
}

function inWeek(at: Date | null, bounds: { start: Date; end: Date }): boolean {
  return at !== null && at >= bounds.start && at < bounds.end;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function dayMonth(date: string): { day: number; month: string } {
  const d = new Date(utcMidnight(date));
  return { day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] };
}

/** "Mon 14 to Sun 20 December", or "Mon 28 December to Sun 3 January" across months. */
export function weekTitle(week: string): string {
  const a = dayMonth(week);
  const b = dayMonth(addDays(week, 6));
  return a.month === b.month ? `Mon ${a.day} to Sun ${b.day} ${b.month}` : `Mon ${a.day} ${a.month} to Sun ${b.day} ${b.month}`;
}

/** "14 to 20 Dec", or "28 Dec to 3 Jan" across months. */
export function weekShort(week: string): string {
  const a = dayMonth(week);
  const b = dayMonth(addDays(week, 6));
  const am = a.month.slice(0, 3);
  const bm = b.month.slice(0, 3);
  return am === bm ? `${a.day} to ${b.day} ${bm}` : `${a.day} ${am} to ${b.day} ${bm}`;
}

/** "19 Jan". */
export function shortDate(date: string): string {
  const d = dayMonth(date);
  return `${d.day} ${d.month.slice(0, 3)}`;
}

// ── The "fewer than 5" rule ───────────────────────────────────────

/** A count the screen may show, or null when it describes fewer than 5 women. */
export type Shown = number | null;

export function shownCount(n: number): Shown {
  return n < MIN_WOMEN ? null : n;
}

/** A share (0 to 1) the screen may show, or null when either count is under 5. */
export function shownShare(numerator: number, denominator: number): Shown {
  if (denominator < MIN_WOMEN || numerator < MIN_WOMEN) return null;
  return numerator / denominator;
}

/** 1234 → "1,234". */
export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function countText(n: Shown): string {
  return n === null ? FEWER_THAN_5 : formatCount(n);
}

/** 0.1364 → "13.6%" (or "14%" with 0 decimals). */
export function shareText(share: Shown, decimals = 1): string {
  return share === null ? FEWER_THAN_5 : `${(share * 100).toFixed(decimals)}%`;
}

// ── Facts read from the database ──────────────────────────────────

export interface RunFact {
  startedAt: Date;
  submittedAt: Date | null;
  source: Source | null;
  /** Her first visit, for the kykNET night. */
  firstSeenAt: Date | null;
  /** The language she gave C1 in (en, af, zu, xh). */
  lang: string | null;
}

/** One woman's journey firsts, from research.journey_events. */
export interface WomanFact {
  group: PriceGroup;
  firstPaywallAt: Date | null;
  firstPaidAt: Date | null;
  firstMatchedAt: Date | null;
  paidReason: PaidReason | null;
  /** Her latest C3 is a grant. */
  hasC3: boolean;
}

export interface FunnelFacts {
  runs: RunFact[];
  /** When each results email (her download) was queued. */
  resultsEmails: Date[];
  women: WomanFact[];
}

// ── The weekly funnel ─────────────────────────────────────────────

export type SourceRow =
  | { kind: "kyknet"; night: (typeof KYKNET_NIGHTS)[number] }
  | { kind: Exclude<Source, "kyknet"> };

export const SOURCE_ROWS: readonly SourceRow[] = [
  ...KYKNET_NIGHTS.map((night) => ({ kind: "kyknet" as const, night })),
  { kind: "fb" },
  { kind: "rooirose" },
  { kind: "share" },
  { kind: "direct" },
];

export function sourceLabel(row: SourceRow): string {
  switch (row.kind) {
    case "kyknet":
      return `kykNET ${shortDate(row.night)}`;
    case "fb":
      return "Meta";
    case "rooirose":
      return "Rooi Rose";
    case "share":
      return "Shared by a friend";
    case "direct":
      return "Direct";
  }
}

/** The kykNET night a visitor first seen at `at` counts towards. */
export function kyknetNight(at: Date | null): (typeof KYKNET_NIGHTS)[number] {
  const date = at ? sastDate(at) : KYKNET_NIGHTS[0];
  let night: (typeof KYKNET_NIGHTS)[number] = KYKNET_NIGHTS[0];
  for (const n of KYKNET_NIGHTS) if (n <= date) night = n;
  return night;
}

function sourceKey(row: SourceRow): string {
  return row.kind === "kyknet" ? `kyknet:${row.night}` : row.kind;
}

function runSourceKey(run: RunFact): string {
  const source = run.source ?? "direct";
  return source === "kyknet" ? `kyknet:${kyknetNight(run.firstSeenAt)}` : source;
}

export interface BarDatum {
  label: string;
  value: Shown;
  /** 0 to 1 against the largest shown value in the list. */
  fill: number;
}

function bars(items: { label: string; n: number }[]): BarDatum[] {
  const shown = items.map((i) => shownCount(i.n));
  const max = Math.max(0, ...shown.map((v) => v ?? 0));
  return items.map((i, k) => ({ label: i.label, value: shown[k], fill: max > 0 && shown[k] !== null ? shown[k]! / max : 0 }));
}

const REASON_ROWS: { reason: PaidReason; label: string }[] = [
  { reason: "doctor", label: "See a doctor" },
  { reason: "diary", label: "Daily diary" },
  { reason: "learn", label: "Menopause 101" },
];

export interface WeeklyFunnel {
  week: string;
  title: string;
  previous: string;
  /** Null when the week shown is this week. */
  next: string | null;
  progress: { completed: Shown; fill: number };
  kpis: {
    started: Shown;
    completed: Shown;
    downloaded: Shown;
    sawPaywall: Shown;
    paid: Shown;
    matchedIn48h: Shown;
  };
  bySource: BarDatum[];
  byLanguage: BarDatum[];
  paywallByGroup: BarDatum[];
  matteredMost: { label: string; A: Shown; B: Shown }[];
}

function isEnglish(lang: string | null): boolean {
  return (lang ?? "en").slice(0, 2) === "en";
}

export function weeklyFunnel(facts: FunnelFacts, week: string, now: Date): WeeklyFunnel {
  const b = weekBounds(week);
  const upTo = b.end < now ? b.end : now;
  const current = weekOf(now);

  const completedRuns = facts.runs.filter((r) => inWeek(r.submittedAt, b));
  const completedSoFar = facts.runs.filter((r) => r.submittedAt !== null && r.submittedAt < upTo).length;
  const sawPaywall = facts.women.filter((w) => inWeek(w.firstPaywallAt, b));
  const paid = facts.women.filter((w) => inWeek(w.firstPaidAt, b));

  // Matched in 48h: women who paid this week on the doctor path with C3.
  // Someone still inside her 48 hours and not yet matched isn't counted yet.
  const toMatch = paid.filter((w) => w.paidReason === "doctor" && w.hasC3);
  const window = MATCH_WINDOW_HOURS * HOUR_MS;
  const decided = toMatch.filter((w) => w.firstMatchedAt !== null || now.getTime() - w.firstPaidAt!.getTime() >= window);
  const inTime = decided.filter(
    (w) => w.firstMatchedAt !== null && w.firstMatchedAt.getTime() - w.firstPaidAt!.getTime() <= window,
  );

  const bySourceCounts = new Map<string, number>();
  for (const r of completedRuns) bySourceCounts.set(runSourceKey(r), (bySourceCounts.get(runSourceKey(r)) ?? 0) + 1);

  const shownCompleted = shownCount(completedSoFar);

  return {
    week,
    title: weekTitle(week),
    previous: previousWeek(week),
    next: week < current ? nextWeek(week) : null,
    progress: {
      completed: shownCompleted,
      fill: shownCompleted === null ? 0 : Math.min(1, shownCompleted / COMPLETED_TARGET_HIGH),
    },
    kpis: {
      started: shownCount(facts.runs.filter((r) => inWeek(r.startedAt, b)).length),
      completed: shownCount(completedRuns.length),
      downloaded: shownCount(facts.resultsEmails.filter((at) => inWeek(at, b)).length),
      sawPaywall: shownCount(sawPaywall.length),
      paid: shownCount(paid.length),
      matchedIn48h: shownShare(inTime.length, decided.length),
    },
    bySource: bars(SOURCE_ROWS.map((row) => ({ label: sourceLabel(row), n: bySourceCounts.get(sourceKey(row)) ?? 0 }))),
    byLanguage: bars([
      { label: "English", n: completedRuns.filter((r) => isEnglish(r.lang)).length },
      { label: "Afrikaans", n: completedRuns.filter((r) => r.lang === "af").length },
      ...otherLanguages(completedRuns),
    ]),
    paywallByGroup: bars([
      { label: "R99", n: sawPaywall.filter((w) => w.group === "A").length },
      { label: "R149", n: sawPaywall.filter((w) => w.group === "B").length },
    ]),
    matteredMost: REASON_ROWS.map(({ reason, label }) => ({
      label,
      A: shownCount(paid.filter((w) => w.group === "A" && w.paidReason === reason).length),
      B: shownCount(paid.filter((w) => w.group === "B" && w.paidReason === reason).length),
    })),
  };
}

/** isiZulu and isiXhosa rows appear only in a week that has any. */
function otherLanguages(runs: RunFact[]): { label: string; n: number }[] {
  const rows: { label: string; n: number }[] = [];
  const zu = runs.filter((r) => r.lang === "zu").length;
  const xh = runs.filter((r) => r.lang === "xh").length;
  if (zu > 0) rows.push({ label: "isiZulu", n: zu });
  if (xh > 0) rows.push({ label: "isiXhosa", n: xh });
  return rows;
}

// ── H1 ────────────────────────────────────────────────────────────

export interface H1Row {
  week: string;
  weekLabel: string;
  group: "R99" | "R149";
  saw: Shown;
  paid: Shown;
  h1: Shown;
  /** The last day of the 30-day window (SAST), and whether it has passed. */
  windowEnds: string;
  closed: boolean;
}

export interface H1Table {
  rows: H1Row[];
  total: { R99: { saw: Shown; paid: Shown; h1: Shown }; R149: { saw: Shown; paid: Shown; h1: Shown } };
}

/** True when she paid within 30 days of first seeing the paywall. */
export function paidWithinWindow(w: WomanFact): boolean {
  if (!w.firstPaywallAt || !w.firstPaidAt) return false;
  const gap = w.firstPaidAt.getTime() - w.firstPaywallAt.getTime();
  return gap >= 0 && gap <= H1_WINDOW_DAYS * DAY_MS;
}

/** A week's window ends 30 days after its Sunday, and is closed from the next midnight (SAST). */
export function windowEnds(week: string): string {
  return addDays(week, 6 + H1_WINDOW_DAYS);
}

export function windowClosed(week: string, now: Date): boolean {
  return now >= weekBounds(addDays(windowEnds(week), 1)).start;
}

/**
 * Two rows per week (R99, R149), by the week she first saw the paywall, from
 * the first week anyone saw it to this week. The total counts closed weeks only.
 */
export function h1Table(women: WomanFact[], now: Date): H1Table {
  const seen = women.filter((w) => w.firstPaywallAt !== null);
  const weeks: string[] = [];
  if (seen.length > 0) {
    const first = seen.reduce((min, w) => (w.firstPaywallAt! < min ? w.firstPaywallAt! : min), seen[0].firstPaywallAt!);
    for (let wk = weekOf(first); wk <= weekOf(now); wk = nextWeek(wk)) weeks.push(wk);
  }

  const totals = { A: { saw: 0, paid: 0 }, B: { saw: 0, paid: 0 } };
  const rows: H1Row[] = [];
  for (const week of weeks) {
    const b = weekBounds(week);
    const closed = windowClosed(week, now);
    for (const group of ["A", "B"] as const) {
      const cohort = seen.filter((w) => w.group === group && inWeek(w.firstPaywallAt, b));
      const paidN = cohort.filter(paidWithinWindow).length;
      if (closed) {
        totals[group].saw += cohort.length;
        totals[group].paid += paidN;
      }
      rows.push({
        week,
        weekLabel: weekShort(week),
        group: group === "A" ? "R99" : "R149",
        saw: shownCount(cohort.length),
        paid: shownCount(paidN),
        h1: shownShare(paidN, cohort.length),
        windowEnds: windowEnds(week),
        closed,
      });
    }
  }

  const total = (g: "A" | "B") => ({
    saw: shownCount(totals[g].saw),
    paid: shownCount(totals[g].paid),
    h1: shownShare(totals[g].paid, totals[g].saw),
  });
  return { rows, total: { R99: total("A"), R149: total("B") } };
}
