import { describe, expect, it } from "vitest";
import {
  JOURNEY_STEPS,
  JourneyMoveError,
  assertMove,
  canMove,
  type JourneyStep,
} from "./journey";

/** The spec's allowed moves, written out independently of the domain map. */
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
  ["matched", "booked"],
  ["booked", "attended"],
  ["booked", "no_show"],
  ["no_show", "booked"],
  ["attended", "checkin_6week"],
  ["checkin_6week", "checkin_4month"],
  ["checkin_4month", "complete"],
];

const key = (from: JourneyStep | null, to: string) => `${from ?? "(start)"}->${to}`;
const allowed = new Set(ALLOWED.map(([f, t]) => key(f, t)));

describe("journey moves", () => {
  it("has all twelve steps", () => {
    expect(JOURNEY_STEPS).toHaveLength(12);
  });

  it.each(ALLOWED)("allows %s -> %s", (from, to) => {
    expect(canMove(from, to)).toBe(true);
    expect(() => assertMove(from, to)).not.toThrow();
  });

  it("throws on every other move", () => {
    const froms: (JourneyStep | null)[] = [null, ...JOURNEY_STEPS];
    let rejected = 0;
    for (const from of froms) {
      for (const to of JOURNEY_STEPS) {
        if (allowed.has(key(from, to))) continue;
        expect(canMove(from, to), key(from, to)).toBe(false);
        expect(() => assertMove(from, to), key(from, to)).toThrow(JourneyMoveError);
        rejected += 1;
      }
    }
    expect(rejected).toBe(froms.length * JOURNEY_STEPS.length - ALLOWED.length);
  });

  it("throws on an unknown step", () => {
    expect(() => assertMove("joined", "refunded")).toThrow(JourneyMoveError);
    expect(() => assertMove(null, "")).toThrow(JourneyMoveError);
  });

  it("walks the full happy path", () => {
    const path: JourneyStep[] = [
      "joined",
      "paywall_seen",
      "payment_failed",
      "paid",
      "matched",
      "booked",
      "no_show",
      "booked",
      "attended",
      "checkin_6week",
      "checkin_4month",
      "complete",
    ];
    let at: JourneyStep | null = null;
    for (const step of path) {
      assertMove(at, step);
      at = step;
    }
    expect(at).toBe("complete");
  });
});
