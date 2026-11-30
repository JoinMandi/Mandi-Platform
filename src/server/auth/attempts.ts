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
 * Sign-in attempt counts, per email and per IP, in this process's memory.
 * Staging runs one app container, so one process sees every attempt. A
 * restart clears the counts; Cognito's own lockout still applies behind this.
 *
 * Emails are kept only as a SHA-256 hash, so the map holds no addresses.
 */
const byEmail = new Map<string, AttemptRecord>();
const byIp = new Map<string, AttemptRecord>();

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

/** True when either the email or the IP has used up its attempts. */
export function attemptsBlocked(
  input: { email: string; ip: string },
  now = Date.now(),
): boolean {
  return (
    isBlocked(byEmail.get(emailKey(input.email)), EMAIL_POLICY, now) ||
    isBlocked(byIp.get(input.ip), IP_POLICY, now)
  );
}

/** Every attempt counts against the IP. */
export function noteAttempt(ip: string, now = Date.now()) {
  bump(byIp, ip, IP_POLICY, now);
}

/** Only failures count against the email, so a person who signs in is not locked out. */
export function noteFailure(email: string, now = Date.now()) {
  bump(byEmail, emailKey(email), EMAIL_POLICY, now);
}

/** Tests only. */
export function resetAttempts() {
  byEmail.clear();
  byIp.clear();
}
