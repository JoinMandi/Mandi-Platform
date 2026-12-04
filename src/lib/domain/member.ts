/**
 * The member area (Stage 8a): the home stage card, the Me rows, and her
 * consents on My privacy. Pure, no I/O.
 */
import type { ConsentCode } from "./consent";
import type { ContactChannel, PaidReason } from "./joining";
import type { JourneyStep } from "./journey";
import type { PriceGroup } from "./price-group";
import { addDays, daysBetween, type DayKey } from "./member-dates";
import { nextAppointment, type Appointment } from "./appointments";

// ── Home: the stage card (TP24) ───────────────────────────────────

/**
 * She chose "See a doctor". Before a match: "We're finding your doctor".
 * Stage 7a adds the rest: matched (no appointment yet, "Meet your doctor"),
 * an appointment coming up (with "Questions for your doctor: To do / Done"
 * for her first), her follow-up coming up, and her doctor with nothing booked.
 * The diary and Menopause 101 paths have no stage card.
 */
export type StageCard =
  | { kind: "finding" }
  | { kind: "matched"; doctor: string; town: string | null }
  | {
      kind: "appointment";
      doctor: string;
      town: string | null;
      appointment: Appointment;
      /** Her first appointment only: whether she sent "Before your consultation". Null for other kinds. */
      intakeDone: boolean | null;
    }
  | { kind: "followUp"; doctor: string; town: string | null; appointment: Appointment }
  | { kind: "doctor"; doctor: string; town: string | null };

const AFTER_MATCH: readonly JourneyStep[] = [
  "matched",
  "booked",
  "attended",
  "no_show",
  "checkin_6week",
  "checkin_4month",
];

export function stageCard(input: {
  paidReason: PaidReason | null;
  step: JourneyStep | null;
  doctor: { name: string; town: string | null } | null;
  appointments?: readonly Appointment[];
  intakeSent?: boolean;
  now?: Date;
}): StageCard | null {
  if (input.paidReason !== "doctor") return null;
  if (!(input.step && AFTER_MATCH.includes(input.step) && input.doctor)) return { kind: "finding" };
  const doctor = input.doctor.name;
  const town = input.doctor.town;
  const list = input.appointments ?? [];
  const next = nextAppointment(list, input.now ?? new Date());
  if (next?.kind === "follow_up") return { kind: "followUp", doctor, town, appointment: next };
  if (next) {
    return { kind: "appointment", doctor, town, appointment: next, intakeDone: next.kind === "first" ? Boolean(input.intakeSent) : null };
  }
  if (list.some((a) => a.status !== "cancelled")) return { kind: "doctor", doctor, town };
  return { kind: "matched", doctor, town };
}

/** Her doctor's short name, from any card after the match. */
export function cardDoctor(card: StageCard | null): { name: string; town: string | null } | null {
  if (!card || card.kind === "finding") return null;
  return { name: card.doctor, town: card.town };
}

/** "Dr Naledi" from "Naledi Dlamini" or "Dr Naledi Dlamini": the doctor's first name, as the boards write it. */
export function doctorShortName(name: string): string {
  const parts = name.trim().replace(/^dr\.?\s+/i, "").split(/\s+/);
  return `Dr ${parts[0] ?? ""}`.trim();
}

// ── Me (TP64b) ────────────────────────────────────────────────────

/** "R99" or "R149" a month, from her price group. */
export function membershipPrice(group: PriceGroup | null): "R99" | "R149" | null {
  if (group === "A") return "R99";
  if (group === "B") return "R149";
  return null;
}

/** My doctor: "Dr [name]", "Being matched", or no row when she didn't choose a doctor. */
export type DoctorRow = { kind: "doctor"; name: string } | { kind: "matching" } | null;

export function myDoctorRow(card: StageCard | null): DoctorRow {
  if (!card) return null;
  return card.kind === "finding" ? { kind: "matching" } : { kind: "doctor", name: card.doctor };
}

// ── My privacy (TP63) ─────────────────────────────────────────────

export interface ConsentEvent {
  code: ConsentCode;
  action: "granted" | "withdrawn";
  /** ISO timestamp. */
  at: string;
  channels: ContactChannel[] | null;
}

/** The order the board lists them in. C4 is the voice recording row. */
export const PRIVACY_ORDER: readonly ConsentCode[] = ["C1", "C6", "C2", "C3", "C4", "C5"];

/** What she can do on a row. */
export type PrivacyAction = "withdraw" | "required" | "change" | "none";

export interface PrivacyRow {
  code: ConsentCode;
  /** When she last gave it (ISO). Null for the voice recording row, which isn't a tick. */
  givenAt: string | null;
  action: PrivacyAction;
  channels: ContactChannel[] | null;
}

/**
 * One row per consent she has given and not withdrawn, latest grant per code,
 * in the board's order. The voice recording row is shown on the doctor path
 * only, marked "Required". Check-in contact (C5) is changed, not withdrawn,
 * here: "Change" withdraws it and she ticks again on the follow-up screen.
 */
export function privacyRows(events: readonly ConsentEvent[], opts: { doctorPath: boolean }): PrivacyRow[] {
  const latest = new Map<ConsentCode, ConsentEvent>();
  for (const e of [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) latest.set(e.code, e);
  const rows: PrivacyRow[] = [];
  for (const code of PRIVACY_ORDER) {
    if (code === "C4") {
      if (opts.doctorPath) rows.push({ code, givenAt: null, action: "required", channels: null });
      continue;
    }
    const e = latest.get(code);
    if (!e || e.action !== "granted") continue;
    rows.push({ code, givenAt: e.at, action: code === "C5" ? "change" : "withdraw", channels: e.channels });
  }
  return rows;
}

/** Codes she may withdraw on My privacy. C4 is part of every pilot appointment and is not withdrawn here. */
export const WITHDRAWABLE: readonly ConsentCode[] = ["C1", "C2", "C3", "C5", "C6"];

export function canWithdraw(code: unknown): code is ConsentCode {
  return typeof code === "string" && (WITHDRAWABLE as readonly string[]).includes(code);
}

/** True when her latest row for `code` is a grant. */
export function hasActiveConsent(events: readonly ConsentEvent[], code: ConsentCode): boolean {
  let last: ConsentEvent | null = null;
  for (const e of events) {
    if (e.code !== code) continue;
    if (!last || Date.parse(e.at) >= Date.parse(last.at)) last = e;
  }
  return last?.action === "granted";
}

/**
 * Check-in contact (C5): the channels she may be contacted on now. None once
 * she has withdrawn it. Whatever sends check-ins asks this first.
 */
export function checkinChannels(events: readonly ConsentEvent[]): ContactChannel[] {
  let last: ConsentEvent | null = null;
  for (const e of events) {
    if (e.code !== "C5") continue;
    if (!last || Date.parse(e.at) >= Date.parse(last.at)) last = e;
  }
  return last?.action === "granted" ? (last.channels ?? []) : [];
}

// ── Ask for your data (TP72) ──────────────────────────────────────

export const DATA_REQUEST_KINDS = ["copy", "correct", "delete", "object"] as const;
export type DataRequestKind = (typeof DATA_REQUEST_KINDS)[number];

export function isDataRequestKind(value: unknown): value is DataRequestKind {
  return typeof value === "string" && (DATA_REQUEST_KINDS as readonly string[]).includes(value);
}

/** A free-text box only for "Correct something" and "I object". */
export function takesDetails(kind: DataRequestKind): boolean {
  return kind === "correct" || kind === "object";
}

export const DATA_REQUEST_DETAILS_MAX = 2000;

/** Her words for a correction or objection, trimmed; null when the kind takes none or she wrote nothing. */
export function requestDetails(kind: DataRequestKind, raw: unknown): string | null {
  if (!takesDetails(kind) || typeof raw !== "string") return null;
  const text = raw.trim().slice(0, DATA_REQUEST_DETAILS_MAX);
  return text.length > 0 ? text : null;
}

/** We answer within 30 days; the team is alerted when a request has been open 25. */
export const ANSWER_WITHIN_DAYS = 30;
export const ALERT_AFTER_DAYS = 25;

export function needsDataRequestAlert(receivedOn: DayKey, today: DayKey): boolean {
  return daysBetween(receivedOn, today) >= ALERT_AFTER_DAYS;
}

/** The last day to answer: 30 days from the day it arrived. */
export function answerBy(receivedOn: DayKey): DayKey {
  return addDays(receivedOn, ANSWER_WITHIN_DAYS);
}

/** The information officer's address, from INFORMATION_OFFICER_EMAIL: one plain address, or null. */
export function informationOfficerAddress(value: string | undefined): string | null {
  const v = value?.trim();
  return v && /^[^\s@<>(),;:"]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(v) ? v : null;
}

/** Booking opens on 5 January (the board's line on the matched card). Stage 7 brings booking itself. */
export const BOOKING_OPENS: DayKey = "2027-01-05";

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A data request id as the admin list sends it back: a lower-case UUID. */
export function isDataRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID.test(value);
}
