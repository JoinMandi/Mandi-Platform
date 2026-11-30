/**
 * Answers given without signal. Every answer is kept on the device first
 * (questionnaire progress); this remembers which ones the server hasn't
 * stored yet and sends them once she is back online, oldest first. C1 goes
 * before anything else: `consentReady` must say yes before a single answer
 * leaves the device. A finished run is marked complete only after all its
 * answers are stored.
 */

type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const UNSYNCED_KEY = "mandi-unsynced-answers";
/** The run a finished questionnaire's leftover answers and completion belong to. */
export const SYNC_RUN_KEY = "mandi-sync-run";
export const PENDING_COMPLETE_KEY = "mandi-pending-complete";

function read(storage: KeyValue): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(UNSYNCED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function write(storage: KeyValue, ids: string[]) {
  if (ids.length === 0) storage.removeItem(UNSYNCED_KEY);
  else storage.setItem(UNSYNCED_KEY, JSON.stringify(ids));
}

export function unsyncedAnswers(storage: KeyValue): string[] {
  return read(storage);
}

/** An answer changed: it needs sending (again), after the ones already waiting. */
export function markUnsynced(storage: KeyValue, questionKey: string) {
  write(storage, [...read(storage).filter((id) => id !== questionKey), questionKey]);
}

/** The questionnaire is finished: remember its run so the rest can follow later. */
export function markFinished(storage: KeyValue, token: string) {
  storage.setItem(SYNC_RUN_KEY, token);
  storage.setItem(PENDING_COMPLETE_KEY, token);
}

/** Starting a fresh questionnaire: anything waiting from an older run is dropped. */
export function resetSync(storage: KeyValue) {
  storage.removeItem(UNSYNCED_KEY);
  storage.removeItem(SYNC_RUN_KEY);
  storage.removeItem(PENDING_COMPLETE_KEY);
}

export interface SyncDeps {
  online: () => boolean;
  /** Sends a C1 given offline first; false while it still can't be sent. */
  consentReady: () => Promise<boolean>;
  /** The run to save into (starting one if needed), or null. */
  runToken: () => Promise<string | null>;
  /** True when stored (or never storable), false to try again later. */
  saveAnswer: (token: string, questionKey: string, answer: unknown) => Promise<boolean>;
  completeRun: (token: string) => Promise<boolean>;
}

let inflight: Promise<number> | null = null;

/**
 * Sends every waiting answer, in order, and then a pending completion.
 * Returns how many answers were stored. Concurrent callers share one pass;
 * it stops at the first failure and leaves the rest for the next try.
 */
export function syncAnswers(
  storage: KeyValue,
  answers: () => Record<string, unknown>,
  deps: SyncDeps,
): Promise<number> {
  if (!inflight) {
    inflight = pass(storage, answers, deps).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

async function pass(storage: KeyValue, answers: () => Record<string, unknown>, deps: SyncDeps): Promise<number> {
  const waiting = read(storage);
  const complete = storage.getItem(PENDING_COMPLETE_KEY);
  if (waiting.length === 0 && !complete) return 0;
  if (!deps.online()) return 0;
  try {
    if (!(await deps.consentReady())) return 0;
    const token = storage.getItem(SYNC_RUN_KEY) ?? (await deps.runToken());
    if (!token) return 0;

    let stored = 0;
    for (const id of waiting) {
      const value = answers()[id];
      if (value === undefined) continue; // not loaded on this screen yet: keep it waiting
      const ok = await deps.saveAnswer(token, id, value);
      if (!ok) return stored;
      // Changed again while it was being sent: leave it waiting for the next pass.
      if (answers()[id] === value) write(storage, read(storage).filter((x) => x !== id));
      stored++;
    }
    if (complete === token && read(storage).length === 0 && (await deps.completeRun(token))) {
      storage.removeItem(PENDING_COMPLETE_KEY);
      storage.removeItem(SYNC_RUN_KEY);
    }
    return stored;
  } catch {
    return 0; // offline again, or the server is unreachable: try later
  }
}
