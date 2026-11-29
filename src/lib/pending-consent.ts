/**
 * C1 that could not reach the server because she was offline. It waits on
 * the device and is sent before anything else syncs: no answer reaches the
 * server until C1 is stored there.
 */
import type { ConsentResult } from "@/lib/types/models";

export const PENDING_C1_KEY = "mandi-pending-c1";

type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type PendingConsent = { lang: string | null; at: string };
type SendConsent = (lang: string | null) => Promise<ConsentResult>;

/**
 * What the consent screen does when she taps Continue.
 * - `pending` — she was offline: C1 is not sent (a failed call would also
 *   drop the preloaded questionnaire), it waits on the device and she can
 *   answer.
 * - `proceed` — she was online and C1 is stored on the server.
 * - `error` — she was online and C1 was not stored (the server said no, or
 *   the call failed): stay on the page and ask her to try again.
 * `result` is null when no call was made or the call threw.
 */
export function consentOutcome(
  onlineAtStart: boolean,
  result: ConsentResult | null,
): "proceed" | "pending" | "error" {
  if (!onlineAtStart) return "pending";
  return result?.ok ? "proceed" : "error";
}

export function savePendingConsent(storage: KeyValue, lang: string | null, now = new Date()) {
  const pending: PendingConsent = { lang, at: now.toISOString() };
  storage.setItem(PENDING_C1_KEY, JSON.stringify(pending));
}

export function loadPendingConsent(storage: KeyValue): PendingConsent | null {
  try {
    const raw = storage.getItem(PENDING_C1_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingConsent>;
    return typeof parsed.at === "string"
      ? { lang: typeof parsed.lang === "string" ? parsed.lang : null, at: parsed.at }
      : null;
  } catch {
    return null;
  }
}

let inflight: Promise<boolean> | null = null;

/**
 * Resolves true when nothing is pending or the pending C1 has now been
 * stored; false while it still cannot be sent. Concurrent callers share one
 * attempt. Every sync path awaits this first.
 */
export function ensureConsentSynced(storage: KeyValue, send: SendConsent): Promise<boolean> {
  const pending = loadPendingConsent(storage);
  if (!pending) return Promise.resolve(true);
  if (!inflight) {
    inflight = send(pending.lang)
      .then((result) => {
        if (!result.ok) return false;
        storage.removeItem(PENDING_C1_KEY);
        if (result.sessionId) storage.setItem("mandi-session", result.sessionId);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
