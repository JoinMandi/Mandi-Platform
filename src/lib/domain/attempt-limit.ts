/**
 * Attempt limiting for sign-in, as pure functions over a small record. The
 * store that keeps the records lives in src/server/auth/attempts.ts.
 *
 * A fixed window: up to `max` attempts per `windowMs`. Once the window has
 * passed, the count starts again.
 */

export interface AttemptRecord {
  count: number;
  /** Epoch ms when this window started. */
  windowStart: number;
}

export interface AttemptPolicy {
  max: number;
  windowMs: number;
}

/** Sign-in failures for one email: 5 per 15 minutes. */
export const EMAIL_POLICY: AttemptPolicy = { max: 5, windowMs: 15 * 60_000 };

/** Every sign-in attempt from one IP address: 20 per 15 minutes. */
export const IP_POLICY: AttemptPolicy = { max: 20, windowMs: 15 * 60_000 };

function current(
  record: AttemptRecord | undefined,
  policy: AttemptPolicy,
  now: number,
): AttemptRecord | undefined {
  if (!record || now - record.windowStart >= policy.windowMs) return undefined;
  return record;
}

export function isBlocked(
  record: AttemptRecord | undefined,
  policy: AttemptPolicy,
  now: number,
): boolean {
  const live = current(record, policy, now);
  return !!live && live.count >= policy.max;
}

export function recordAttempt(
  record: AttemptRecord | undefined,
  policy: AttemptPolicy,
  now: number,
): AttemptRecord {
  const live = current(record, policy, now);
  return live
    ? { count: live.count + 1, windowStart: live.windowStart }
    : { count: 1, windowStart: now };
}

export function isStale(
  record: AttemptRecord,
  policy: AttemptPolicy,
  now: number,
): boolean {
  return current(record, policy, now) === undefined;
}
