/**
 * The v4 journey: the steps a woman moves through from joining to her last
 * check-in, and the only moves allowed between them. Pure — no I/O.
 *
 * Every journey event written to research.journey_events goes through
 * `resolveMove` first, so the research record can only ever describe a path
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
  "cancelled",
] as const;

export type JourneyStep = (typeof JOURNEY_STEPS)[number];

/**
 * Allowed next steps from each step; each one appends an event. `null` is
 * "no journey yet": the only way in is `joined`.
 *
 * - She can decline or have a payment fail, then see the paywall again.
 * - A failed payment can be retried straight to `paid`.
 * - `matched -> matched` is a change of doctor; `booked -> booked` a reschedule.
 * - A no-show can rebook.
 * - Check-ins come in order after she attended; a missed six-week check-in
 *   is expected, so `attended -> checkin_4month` is allowed.
 * - From `paid` onwards she can cancel. `cancelled` is final.
 */
const MOVES: Record<JourneyStep, readonly JourneyStep[]> = {
  joined: ["paywall_seen"],
  paywall_seen: ["declined", "paid", "payment_failed"],
  declined: ["paywall_seen"],
  payment_failed: ["paid", "declined", "paywall_seen"],
  paid: ["matched", "cancelled"],
  matched: ["matched", "booked", "cancelled"],
  booked: ["booked", "attended", "no_show", "cancelled"],
  no_show: ["booked", "cancelled"],
  attended: ["checkin_6week", "checkin_4month", "cancelled"],
  checkin_6week: ["checkin_4month", "cancelled"],
  checkin_4month: ["complete", "cancelled"],
  complete: ["cancelled"],
  cancelled: [],
};

const START: readonly JourneyStep[] = ["joined"];

export function isJourneyStep(value: unknown): value is JourneyStep {
  return typeof value === "string" && (JOURNEY_STEPS as readonly string[]).includes(value);
}

/** The steps she may move to next (each appends an event). */
export function nextSteps(from: JourneyStep | null): readonly JourneyStep[] {
  return from === null ? START : MOVES[from];
}

/** True when `from -> to` appends a new event. */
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

/**
 * What recording `to` after `from` should do:
 * - `"append"` — an allowed move; write a new event.
 * - `"noop"` — she is already at `to` (a paywall revisit, a webhook retry);
 *   keep the first event and write nothing.
 * Throws `JourneyMoveError` for every other move.
 */
export function resolveMove(from: JourneyStep | null, to: string): "append" | "noop" {
  if (!isJourneyStep(to)) throw new JourneyMoveError(from, to);
  if (canMove(from, to)) return "append";
  if (from === to) return "noop";
  throw new JourneyMoveError(from, to);
}
