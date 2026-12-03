import {
  isBlocked,
  isStale,
  recordAttempt,
  type AttemptPolicy,
  type AttemptRecord,
} from "@/lib/domain/attempt-limit";

/** Upper bound on keys, so a flood of new IPs can't grow memory. */
const MAX_KEYS = 50_000;

export interface IpLimiter {
  /** Counts this request; false when the IP has used up its window. */
  allow(ip: string, now?: number): boolean;
  /** Seconds until the IP's window ends (at least 1). */
  retryAfter(ip: string, now?: number): number;
  /** Tests only. */
  reset(): void;
}

/**
 * A per-IP fixed window in this process's memory, like the sign-in limits
 * (src/server/auth/attempts.ts). Staging runs one app container, so one
 * process sees every request. A restart clears the counts.
 */
export function createIpLimiter(policy: AttemptPolicy): IpLimiter {
  const byIp = new Map<string, AttemptRecord>();

  function prune(now: number) {
    if (byIp.size < MAX_KEYS) return;
    byIp.forEach((record, key) => {
      if (isStale(record, policy, now)) byIp.delete(key);
    });
    while (byIp.size >= MAX_KEYS) {
      const first = byIp.keys().next().value;
      if (first === undefined) break;
      byIp.delete(first);
    }
  }

  return {
    allow(ip, now = Date.now()) {
      if (isBlocked(byIp.get(ip), policy, now)) return false;
      prune(now);
      byIp.set(ip, recordAttempt(byIp.get(ip), policy, now));
      return true;
    },
    retryAfter(ip, now = Date.now()) {
      const record = byIp.get(ip);
      const ends = record ? record.windowStart + policy.windowMs : now;
      return Math.max(1, Math.ceil((ends - now) / 1000));
    },
    reset() {
      byIp.clear();
    },
  };
}
