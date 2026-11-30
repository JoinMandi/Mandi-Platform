import { beforeEach, describe, expect, it, vi } from "vitest";

// The real actions, visitor, consent and journey helpers run. Only cookies,
// the db wrappers and the data-access modules beneath them are faked.
const h = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const visitors = new Map<string, Record<string, unknown>>();
  const journey: { visitor_id: string; from_step: string | null; step: string }[] = [];
  const consents: Record<string, unknown>[] = [];
  const runs = new Map<string, { id: string; status: string; visitor_id: string | null }>();
  return { jar, visitors, journey, consents, runs, failConsentWrite: { on: false } };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (h.jar.has(name) ? { name, value: h.jar.get(name)! } : undefined),
    set: (name: string, value: string) => void h.jar.set(name, value),
  }),
}));
vi.mock("@/server/auth", () => ({ getSessionUser: async () => null }));
vi.mock("@/server/db/withUser", () => ({
  withUser: (_u: unknown, fn: (db: unknown) => unknown) => fn({}),
  withService: (fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/sessions", () => ({
  insertConsentSession: async () => "session-1",
}));
vi.mock("@/server/data/consents", () => ({
  insertConsentRecord: async (_db: unknown, record: Record<string, unknown>) => {
    if (h.failConsentWrite.on) throw new Error("db down");
    h.consents.push(record);
    return `consent-${h.consents.length}`;
  },
  visitorHasConsent: async (_db: unknown, visitorId: string, code: string) =>
    h.consents.some(
      (c) => c.visitor_id === visitorId && c.consent_code === code && c.action === "granted",
    ),
}));
vi.mock("@/server/data/visitors", () => ({
  ensureVisitorRow: async (_db: unknown, v: Record<string, unknown>) => {
    const id = v.visitor_id as string;
    if (!h.visitors.has(id)) h.visitors.set(id, { ...v, first_seen_at: "now" });
    return h.visitors.get(id);
  },
  findVisitor: async (_db: unknown, id: string) => h.visitors.get(id) ?? null,
}));
vi.mock("@/server/data/journey-events", () => ({
  lockVisitorJourney: async () => {},
  lastJourneyEvent: async (_db: unknown, id: string) =>
    [...h.journey].reverse().find((e) => e.visitor_id === id) ?? null,
  insertJourneyEvent: async (_db: unknown, e: (typeof h.journey)[number]) => {
    h.journey.push(e);
    return { id: h.journey.length, ...e };
  },
}));
const runData = vi.hoisted(() => ({
  insertRun: vi.fn(async () => "run-1"),
  upsertRunItem: vi.fn(async () => {}),
  submitRunByToken: vi.fn(async () => 1),
}));
vi.mock("@/server/data/questionnaire-runs", () => ({
  ...runData,
  findRunByToken: async (_db: unknown, token: string) => h.runs.get(token) ?? null,
  listRunItems: vi.fn(async () => []),
}));
const insertResponse = vi.hoisted(() => vi.fn(async () => ({ id: "r1" })));
vi.mock("@/server/data/questionnaire", () => ({ insertResponse }));

import { acceptV4Consent } from "./consent";
import { completeRun, saveRunAnswer, startRun } from "./questionnaire-run";
import { submitQuestionnaire } from "./questionnaire";
import { assignPriceGroup } from "@/lib/domain/price-group";

const STRANGER = "99999999-9999-4999-8999-999999999999";

beforeEach(() => {
  h.jar.clear();
  h.visitors.clear();
  h.journey.length = 0;
  h.consents.length = 0;
  h.runs.clear();
  h.failConsentWrite.on = false;
  runData.insertRun.mockClear();
  runData.upsertRunItem.mockClear();
  runData.submitRunByToken.mockClear();
  insertResponse.mockClear();
});

describe("acceptV4Consent", () => {
  it("writes one C1 row with its wording version", async () => {
    expect(await acceptV4Consent("zu")).toEqual({ ok: true, sessionId: "session-1" });
    expect(h.consents).toHaveLength(1);
    expect(h.consents[0]).toMatchObject({
      consent_code: "C1",
      action: "granted",
      wording_version: "C1-2026-12-14",
      language_code: "zu",
      user_id: null,
    });
    expect(h.consents[0].visitor_id).toBe(h.jar.get("mandi_vid"));
  });

  it("reports failure when C1 cannot be stored, and records no journey", async () => {
    h.failConsentWrite.on = true;
    expect(await acceptV4Consent("en")).toEqual({ ok: false });
    expect(h.consents).toHaveLength(0);
    expect(h.journey).toHaveLength(0);
  });

  it("creates her visitor with a stored price group and sets the cookie", async () => {
    h.jar.set("mandi_src", "/kyknet|staging.joinmandi.com");
    await acceptV4Consent("en");
    const vid = h.jar.get("mandi_vid")!;
    expect(vid).toMatch(/^[0-9a-f-]{36}$/);
    expect(h.visitors.get(vid)).toMatchObject({
      price_group: assignPriceGroup(vid),
      source: "kyknet",
      landing_path: "/kyknet",
      landing_host: "staging.joinmandi.com",
    });
  });

  it("starts the journey at joined, once", async () => {
    await acceptV4Consent("en");
    await acceptV4Consent("en");
    expect(h.journey.map((e) => e.step)).toEqual(["joined"]);
    expect(h.visitors.size).toBe(1);
  });

  it("keeps the same visitor and price group through the cookie", async () => {
    await acceptV4Consent("en");
    const vid = h.jar.get("mandi_vid")!;
    const group = h.visitors.get(vid)!.price_group;
    await acceptV4Consent("af");
    expect(h.jar.get("mandi_vid")).toBe(vid);
    expect(h.visitors.get(vid)!.price_group).toBe(group);
    expect(h.consents.map((c) => c.visitor_id)).toEqual([vid, vid]);
  });
});

describe("startRun", () => {
  it("puts kyknet on the run when she arrived via /kyknet", async () => {
    h.jar.set("mandi_src", "/kyknet|staging.joinmandi.com");
    await acceptV4Consent("en");
    expect(await startRun()).toEqual(expect.any(String));
    expect(runData.insertRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ source: "kyknet", visitor_id: h.jar.get("mandi_vid") }),
    );
  });

  it("uses the stored first touch, not a later cookie", async () => {
    h.jar.set("mandi_src", "/fb|joinmandi.com");
    await acceptV4Consent("en");
    h.jar.set("mandi_src", "/share|joinmandi.com");
    await startRun();
    expect(runData.insertRun).toHaveBeenCalledWith({}, expect.objectContaining({ source: "fb" }));
  });

  it("refuses without a visitor cookie", async () => {
    h.jar.set("mandi_src", "/rooirose|joinmandi.com");
    expect(await startRun()).toBeNull();
    expect(runData.insertRun).not.toHaveBeenCalled();
  });

  it("refuses a visitor with no C1 row", async () => {
    h.visitors.set(STRANGER, { visitor_id: STRANGER, price_group: "A", source: "direct" });
    h.jar.set("mandi_vid", STRANGER);
    expect(await startRun()).toBeNull();
    expect(runData.insertRun).not.toHaveBeenCalled();
  });

  it("refuses a visitor whose latest C1 is withdrawn", async () => {
    await acceptV4Consent("en");
    for (const c of h.consents) c.action = "withdrawn";
    expect(await startRun()).toBeNull();
    expect(runData.insertRun).not.toHaveBeenCalled();
  });
});

describe("saveRunAnswer and completeRun", () => {
  it("store answers and submit for a run whose visitor has C1", async () => {
    await acceptV4Consent("en");
    h.runs.set("tok", { id: "run-1", status: "in_progress", visitor_id: h.jar.get("mandi_vid")! });
    expect(await saveRunAnswer("tok", "1", 3)).toBe(true);
    expect(await completeRun("tok")).toBe(true);
    expect(runData.upsertRunItem).toHaveBeenCalledWith({}, "run-1", "1", 3);
    expect(runData.submitRunByToken).toHaveBeenCalledWith({}, "tok");
  });

  it.each([
    ["no visitor", null],
    ["a visitor without C1", STRANGER],
  ])("refuse a run with %s", async (_label, visitorId) => {
    h.runs.set("tok", { id: "run-1", status: "in_progress", visitor_id: visitorId });
    // Not stored yet: the device keeps them and tries again once C1 is there.
    expect(await saveRunAnswer("tok", "1", 3)).toBe(false);
    expect(await completeRun("tok")).toBe(false);
    expect(runData.upsertRunItem).not.toHaveBeenCalled();
    expect(runData.submitRunByToken).not.toHaveBeenCalled();
  });
});

describe("submitQuestionnaire", () => {
  const args = { answers: { "1": 2 }, responseId: "00000000-0000-4000-8000-0000000000aa" };

  it("stores the response once her visitor has C1", async () => {
    await acceptV4Consent("en");
    expect(await submitQuestionnaire(args)).toEqual({ stored: true });
    expect(insertResponse).toHaveBeenCalledTimes(1);
  });

  it("refuses without a visitor cookie", async () => {
    expect(await submitQuestionnaire(args)).toEqual({ stored: false });
    expect(insertResponse).not.toHaveBeenCalled();
  });

  it("refuses a visitor with no C1 row", async () => {
    h.jar.set("mandi_vid", STRANGER);
    expect(await submitQuestionnaire(args)).toEqual({ stored: false });
    expect(insertResponse).not.toHaveBeenCalled();
  });
});
