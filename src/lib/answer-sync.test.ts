import { describe, expect, it, vi } from "vitest";
import {
  PENDING_COMPLETE_KEY,
  SYNC_RUN_KEY,
  markFinished,
  markUnsynced,
  resetSync,
  syncAnswers,
  unsyncedAnswers,
  type SyncDeps,
} from "./answer-sync";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

function deps(over: Partial<SyncDeps> = {}) {
  const order: string[] = [];
  const d: SyncDeps = {
    online: () => true,
    consentReady: vi.fn(async () => {
      order.push("C1");
      return true;
    }),
    runToken: vi.fn(async () => "tok"),
    saveAnswer: vi.fn(async (_t: string, id: string) => {
      order.push(`answer ${id}`);
      return true;
    }),
    completeRun: vi.fn(async () => {
      order.push("complete");
      return true;
    }),
    ...over,
  };
  return { d, order };
}

describe("answers given without signal", () => {
  it("are kept while offline and sent once she is back, C1 first, in order", async () => {
    const storage = memory();
    const answers = { "6": 2, "7": 3, "8": 1 };
    let online = false;
    const { d, order } = deps({ online: () => online });

    for (const id of ["6", "7", "8"]) {
      markUnsynced(storage, id);
      expect(await syncAnswers(storage, () => answers, d)).toBe(0);
    }
    expect(unsyncedAnswers(storage)).toEqual(["6", "7", "8"]);
    expect(d.saveAnswer).not.toHaveBeenCalled();

    online = true;
    expect(await syncAnswers(storage, () => answers, d)).toBe(3);
    expect(order).toEqual(["C1", "answer 6", "answer 7", "answer 8"]);
    expect(unsyncedAnswers(storage)).toEqual([]);
  });

  it("sends nothing while C1 is still waiting on the device", async () => {
    const storage = memory();
    markUnsynced(storage, "6");
    const { d } = deps({ consentReady: async () => false });
    expect(await syncAnswers(storage, () => ({ "6": 1 }), d)).toBe(0);
    expect(d.saveAnswer).not.toHaveBeenCalled();
    expect(unsyncedAnswers(storage)).toEqual(["6"]);
  });

  it("stops at the first failure and keeps the rest for next time, each sent once", async () => {
    const storage = memory();
    ["6", "7", "8"].forEach((id) => markUnsynced(storage, id));
    let fail = true;
    const { d } = deps({ saveAnswer: vi.fn(async (_t, id) => !(fail && id === "7")) });
    expect(await syncAnswers(storage, () => ({ "6": 1, "7": 2, "8": 3 }), d)).toBe(1);
    expect(unsyncedAnswers(storage)).toEqual(["7", "8"]);
    fail = false;
    expect(await syncAnswers(storage, () => ({ "6": 1, "7": 2, "8": 3 }), d)).toBe(2);
    expect((d.saveAnswer as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1])).toEqual(["6", "7", "7", "8"]);
  });

  it("a changed answer is sent again, last", () => {
    const storage = memory();
    ["6", "7"].forEach((id) => markUnsynced(storage, id));
    markUnsynced(storage, "6");
    expect(unsyncedAnswers(storage)).toEqual(["7", "6"]);
  });

  it("two passes at once share one, so nothing is sent twice", async () => {
    const storage = memory();
    markUnsynced(storage, "6");
    const { d } = deps();
    await Promise.all([syncAnswers(storage, () => ({ "6": 1 }), d), syncAnswers(storage, () => ({ "6": 1 }), d)]);
    expect(d.saveAnswer).toHaveBeenCalledTimes(1);
  });

  it("an answer not loaded on this screen yet waits instead of being dropped", async () => {
    const storage = memory();
    markUnsynced(storage, "6");
    const { d } = deps();
    await syncAnswers(storage, () => ({}), d);
    expect(unsyncedAnswers(storage)).toEqual(["6"]);
  });

  it("a finished run is completed after its last answers, into that run", async () => {
    const storage = memory();
    markUnsynced(storage, "48");
    markFinished(storage, "finished-run");
    const { d, order } = deps({ runToken: vi.fn(async () => "a-new-run") });
    await syncAnswers(storage, () => ({ "48": 2 }), d);
    expect(d.saveAnswer).toHaveBeenCalledWith("finished-run", "48", 2);
    expect(d.runToken).not.toHaveBeenCalled();
    expect(order).toEqual(["C1", "answer 48", "complete"]);
    expect(storage.getItem(PENDING_COMPLETE_KEY)).toBeNull();
    expect(storage.getItem(SYNC_RUN_KEY)).toBeNull();
  });

  it("resetSync drops what an older run left behind", () => {
    const storage = memory();
    markUnsynced(storage, "6");
    markFinished(storage, "old");
    resetSync(storage);
    expect(unsyncedAnswers(storage)).toEqual([]);
    expect(storage.getItem(SYNC_RUN_KEY)).toBeNull();
  });
});
