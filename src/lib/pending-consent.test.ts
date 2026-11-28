import { describe, expect, it, vi } from "vitest";
import {
  PENDING_C1_KEY,
  consentOutcome,
  ensureConsentSynced,
  loadPendingConsent,
  savePendingConsent,
} from "./pending-consent";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("consentOutcome", () => {
  it("proceeds once C1 is stored", () => {
    expect(consentOutcome(true, { ok: true, sessionId: "s" })).toBe("proceed");
    expect(consentOutcome(true, { ok: true, sessionId: null })).toBe("proceed");
  });

  it("shows an error when saving fails while online", () => {
    expect(consentOutcome(true, { ok: false })).toBe("error");
    expect(consentOutcome(true, null)).toBe("error");
  });

  it("keeps C1 pending when she is offline", () => {
    expect(consentOutcome(false, null)).toBe("pending");
  });
});

describe("pending C1", () => {
  it("round-trips through storage", () => {
    const s = memoryStorage();
    savePendingConsent(s, "zu", new Date("2026-12-14T08:00:00Z"));
    expect(loadPendingConsent(s)).toEqual({ lang: "zu", at: "2026-12-14T08:00:00.000Z" });
  });

  it("ignores junk", () => {
    const s = memoryStorage();
    s.setItem(PENDING_C1_KEY, "{not json");
    expect(loadPendingConsent(s)).toBeNull();
    s.setItem(PENDING_C1_KEY, JSON.stringify({ lang: "en" }));
    expect(loadPendingConsent(s)).toBeNull();
  });

  it("is ready straight away when nothing is pending", async () => {
    const send = vi.fn();
    expect(await ensureConsentSynced(memoryStorage(), send)).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends the pending C1 once, then clears it and keeps the session", async () => {
    const s = memoryStorage();
    savePendingConsent(s, "af");
    const send = vi.fn(async () => ({ ok: true as const, sessionId: "session-9" }));
    const [a, b] = await Promise.all([
      ensureConsentSynced(s, send),
      ensureConsentSynced(s, send),
    ]);
    expect([a, b]).toEqual([true, true]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("af");
    expect(s.getItem(PENDING_C1_KEY)).toBeNull();
    expect(s.getItem("mandi-session")).toBe("session-9");
  });

  it("stays pending and blocks sync while it cannot be sent", async () => {
    const s = memoryStorage();
    savePendingConsent(s, "en");
    expect(await ensureConsentSynced(s, async () => Promise.reject(new TypeError("offline")))).toBe(false);
    expect(await ensureConsentSynced(s, async () => ({ ok: false as const }))).toBe(false);
    expect(loadPendingConsent(s)).not.toBeNull();
  });
});
