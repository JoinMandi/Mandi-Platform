/**
 * The v4 journey: the steps a woman moves through from joining to her last
 * check-in, and the only moves allowed between them. Pure — no I/O.
 *
 * Every journey event written to research.journey_events goes through
 * `assertMove` first, so the research record can only ever describe a path
 * this map allows.
 */

export const JOURNEY_STEPS = [
  "joined",
  "paywall_seen",
  "declined",
  "paid",
  "payment_failed",
  "matched",
  "booked",
  "attended",
  "no_show",
  "checkin_6week",
  "checkin_4month",
  "complete",
] as const;

export type JourneyStep = (typeof JOURNEY_STEPS)[number];

/**
 * Allowed next steps from each step. `null` is "no journey yet": the only
 * way in is `joined`.
 *
 * - She can decline or have a payment fail, then see the paywall again.
 * - A failed payment can be retried straight to `paid`.
 * - A no-show can rebook.
 * - Check-ins happen in order, and only after she attended.
 */
const MOVES: Record<JourneyStep, readonly JourneyStep[]> = {
  joined: ["paywall_seen"],
  paywall_seen: ["declined", "paid", "payment_failed"],
  declined: ["paywall_seen"],
  payment_failed: ["paid", "declined", "paywall_seen"],
  paid: ["matched"],
  matched: ["booked"],
  booked: ["attended", "no_show"],
  no_show: ["booked"],
  attended: ["checkin_6week"],
  checkin_6week: ["checkin_4month"],
  checkin_4month: ["complete"],
  complete: [],
};

const START: readonly JourneyStep[] = ["joined"];

export function isJourneyStep(value: unknown): value is JourneyStep {
  return typeof value === "string" && (JOURNEY_STEPS as readonly string[]).includes(value);
}

/** The steps she may move to next. */
export function nextSteps(from: JourneyStep | null): readonly JourneyStep[] {
  return from === null ? START : MOVES[from];
}

export function canMove(from: JourneyStep | null, to: JourneyStep): boolean {
  return nextSteps(from).includes(to);
}

export class JourneyMoveError extends Error {
  constructor(
    readonly from: JourneyStep | null,
    readonly to: string,
  ) {
    super(`journey move not allowed: ${from ?? "(start)"} -> ${to}`);
    this.name = "JourneyMoveError";
  }
}

/** Throws `JourneyMoveError` unless `from -> to` is an allowed move. */
export function assertMove(from: JourneyStep | null, to: string): asserts to is JourneyStep {
  if (!isJourneyStep(to) || !canMove(from, to)) {
    throw new JourneyMoveError(from, to);
  }
}
