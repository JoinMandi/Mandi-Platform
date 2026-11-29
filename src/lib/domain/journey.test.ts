import { describe, expect, it } from "vitest";
import {
  JOURNEY_STEPS,
  JourneyMoveError,
  canMove,
  resolveMove,
  type JourneyStep,
} from "./journey";

/** Moves that append an event, written out independently of the domain map. */
const ALLOWED: [JourneyStep | null, JourneyStep][] = [
  [null, "joined"],
  ["joined", "paywall_seen"],
  ["paywall_seen", "declined"],
  ["paywall_seen", "paid"],
  ["paywall_seen", "payment_failed"],
  ["declined", "paywall_seen"],
  ["payment_failed", "paid"],
  ["payment_failed", "declined"],
  ["payment_failed", "paywall_seen"],
  ["paid", "matched"],
  ["matched", "matched"],
  ["matched", "booked"],
  ["booked", "booked"],
  ["booked", "attended"],
  ["booked", "no_show"],
  ["no_show", "booked"],
  ["attended", "checkin_6week"],
  ["attended", "checkin_4month"],
  ["checkin_6week", "checkin_4month"],
  ["checkin_4month", "complete"],
  // Cancel from paid and every step after it.
  ["paid", "cancelled"],
  ["matched", "cancelled"],
  ["booked", "cancelled"],
  ["attended", "cancelled"],
  ["no_show", "cancelled"],
  ["checkin_6week", "cancelled"],
  ["checkin_4month", "cancelled"],
  ["complete", "cancelled"],
];

const key = (from: JourneyStep | null, to: string) => `${from ?? "(start)"}->${to}`;
const allowed = new Set(ALLOWED.map(([f, t]) => key(f, t)));
const isNoop = (from: JourneyStep | null, to: JourneyStep) =>
  from === to && !allowed.has(key(from, to));

describe("journey moves", () => {
  it("has all thirteen steps", () => {
    expect(JOURNEY_STEPS).toHaveLength(13);
    expect(JOURNEY_STEPS).toContain("cancelled");
  });

  it.each(ALLOWED)("appends %s -> %s", (from, to) => {
    expect(canMove(from, to)).toBe(true);
    expect(resolveMove(from, to)).toBe("append");
  });

  it.each(
    JOURNEY_STEPS.filter((s) => s !== "booked" && s !== "matched").map((s) => [s]),
  )("repeating %s is a no-op", (step) => {
    expect(canMove(step, step)).toBe(false);
    expect(resolveMove(step, step)).toBe("noop");
  });

  it("reschedule and change of doctor append, not no-op", () => {
    expect(resolveMove("booked", "booked")).toBe("append");
    expect(resolveMove("matched", "matched")).toBe("append");
  });

  it("throws on every other move", () => {
    const froms: (JourneyStep | null)[] = [null, ...JOURNEY_STEPS];
    let rejected = 0;
    let noops = 0;
    for (const from of froms) {
      for (const to of JOURNEY_STEPS) {
        if (allowed.has(key(from, to))) continue;
        if (isNoop(from, to)) {
          noops += 1;
          continue;
        }
        expect(canMove(from, to), key(from, to)).toBe(false);
        expect(() => resolveMove(from, to), key(from, to)).toThrow(JourneyMoveError);
        rejected += 1;
      }
    }
    expect(noops).toBe(JOURNEY_STEPS.length - 2);
    expect(rejected).toBe(froms.length * JOURNEY_STEPS.length - ALLOWED.length - noops);
  });

  it("cannot cancel before paying, or leave cancelled", () => {
    for (const from of ["joined", "paywall_seen", "declined", "payment_failed"] as const) {
      expect(() => resolveMove(from, "cancelled")).toThrow(JourneyMoveError);
    }
    expect(() => resolveMove(null, "cancelled")).toThrow(JourneyMoveError);
    for (const to of JOURNEY_STEPS.filter((s) => s !== "cancelled")) {
      expect(() => resolveMove("cancelled", to)).toThrow(JourneyMoveError);
    }
  });

  it("throws on an unknown step", () => {
    expect(() => resolveMove("joined", "refunded")).toThrow(JourneyMoveError);
    expect(() => resolveMove(null, "")).toThrow(JourneyMoveError);
  });

  it("walks a path with a missed six-week check-in", () => {
    const path: JourneyStep[] = [
      "joined",
      "paywall_seen",
      "payment_failed",
      "paid",
      "matched",
      "matched",
      "booked",
      "booked",
      "no_show",
      "booked",
      "attended",
      "checkin_4month",
      "complete",
    ];
    let at: JourneyStep | null = null;
    for (const step of path) {
      expect(resolveMove(at, step), key(at, step)).toBe("append");
      at = step;
    }
    expect(at).toBe("complete");
  });
});
