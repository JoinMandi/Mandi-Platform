import { createHash } from "node:crypto";
import {
  EMAIL_POLICY,
  IP_POLICY,
  isBlocked,
  isStale,
  recordAttempt,
  type AttemptPolicy,
  type AttemptRecord,
} from "@/lib/domain/attempt-limit";

/**
 * Attempt counts, per email and per IP, in this process's memory. Staging
 * runs one app container, so one process sees every attempt. A restart clears
 * the counts; Cognito's own lockout still applies behind this.
 *
 * Sign-in and password reset each have their own counts (same numbers), so
 * reset requests never lock her out of signing in, and failed sign-ins never
 * stop her asking for a reset link.
 *
 * Emails are kept only as a SHA-256 hash, so the maps hold no addresses.
 */

/** Upper bound on keys per map, so a flood of new IPs can't grow memory. */
const MAX_KEYS = 50_000;

function emailKey(email: string): string {
  return createHash("sha256").update(email).digest("hex");
}

function prune(map: Map<string, AttemptRecord>, policy: AttemptPolicy, now: number) {
  if (map.size < MAX_KEYS) return;
  map.forEach((record, key) => {
    if (isStale(record, policy, now)) map.delete(key);
  });
  // Still full of live windows: drop the oldest entries.
  while (map.size >= MAX_KEYS) {
    const first = map.keys().next().value;
    if (first === undefined) break;
    map.delete(first);
  }
}

function bump(
  map: Map<string, AttemptRecord>,
  key: string,
  policy: AttemptPolicy,
  now: number,
) {
  prune(map, policy, now);
  map.set(key, recordAttempt(map.get(key), policy, now));
}

export interface AttemptLimit {
  /** True when either the email or the IP has used up its attempts. */
  blocked(input: { email: string; ip: string }, now?: number): boolean;
  /** Every attempt counts against the IP. */
  noteAttempt(ip: string, now?: number): void;
  /** Only failures count against the email, so a person who signs in is not locked out. */
  noteFailure(email: string, now?: number): void;
  /** Tests only. */
  clear(): void;
}

function createAttemptLimit(emailPolicy: AttemptPolicy, ipPolicy: AttemptPolicy): AttemptLimit {
  const byEmail = new Map<string, AttemptRecord>();
  const byIp = new Map<string, AttemptRecord>();
  return {
    blocked(input, now = Date.now()) {
      return (
        isBlocked(byEmail.get(emailKey(input.email)), emailPolicy, now) ||
        isBlocked(byIp.get(input.ip), ipPolicy, now)
      );
    },
    noteAttempt(ip, now = Date.now()) {
      bump(byIp, ip, ipPolicy, now);
    },
    noteFailure(email, now = Date.now()) {
      bump(byEmail, emailKey(email), emailPolicy, now);
    },
    clear() {
      byEmail.clear();
      byIp.clear();
    },
  };
}

/** Signing in (password and challenge steps) and creating an account. */
export const signinLimit = createAttemptLimit(EMAIL_POLICY, IP_POLICY);

/** Asking for a reset link and setting the new password with it. */
export const passwordResetLimit = createAttemptLimit(EMAIL_POLICY, IP_POLICY);

/** Tests only. */
export function resetAttempts() {
  signinLimit.clear();
  passwordResetLimit.clear();
}
