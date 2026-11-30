import { describe, expect, it } from "vitest";
import { isBlocked, isStale, recordAttempt, type AttemptRecord } from "./attempt-limit";

const policy = { max: 3, windowMs: 1000 };

function times(n: number, now: number): AttemptRecord | undefined {
  let record: AttemptRecord | undefined;
  for (let i = 0; i < n; i += 1) record = recordAttempt(record, policy, now);
  return record;
}

describe("attempt limit", () => {
  it("allows attempts up to the limit, then blocks", () => {
    expect(isBlocked(undefined, policy, 0)).toBe(false);
    expect(isBlocked(times(2, 0), policy, 0)).toBe(false);
    expect(isBlocked(times(3, 0), policy, 0)).toBe(true);
  });

  it("opens again once the window has passed", () => {
    const record = times(3, 0);
    expect(isBlocked(record, policy, 999)).toBe(true);
    expect(isBlocked(record, policy, 1000)).toBe(false);
    expect(isStale(record!, policy, 1000)).toBe(true);
  });

  it("starts a new window after the old one", () => {
    const record = recordAttempt(times(3, 0), policy, 1500);
    expect(record).toEqual({ count: 1, windowStart: 1500 });
  });

  it("does not stretch the window with each attempt", () => {
    let record = recordAttempt(undefined, policy, 0);
    record = recordAttempt(record, policy, 900);
    expect(record.windowStart).toBe(0);
  });
});
