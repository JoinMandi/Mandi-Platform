import { beforeEach, describe, expect, it, vi } from "vitest";

// The real action, visitor, consent and journey helpers run. Only cookies,
// the db wrappers and the data-access modules beneath them are faked.
const h = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const visitors = new Map<string, Record<string, unknown>>();
  const journey: { visitor_id: string; from_step: string | null; step: string }[] = [];
  const consents: Record<string, unknown>[] = [];
  return { jar, visitors, journey, consents };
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
    h.consents.push(record);
    return `consent-${h.consents.length}`;
  },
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
  lastJourneyStep: async (_db: unknown, id: string) =>
    [...h.journey].reverse().find((e) => e.visitor_id === id)?.step ?? null,
  insertJourneyEvent: async (_db: unknown, e: (typeof h.journey)[number]) => {
    h.journey.push(e);
    return { id: h.journey.length, ...e };
  },
}));

import { acceptV4Consent } from "./consent";
import { startRun } from "./questionnaire-run";
import { assignPriceGroup } from "@/lib/domain/price-group";

const insertRun = vi.hoisted(() => vi.fn(async () => "run-1"));
vi.mock("@/server/data/questionnaire-runs", () => ({
  insertRun,
  findRunByToken: vi.fn(),
  listRunItems: vi.fn(),
  submitRunByToken: vi.fn(),
  upsertRunItem: vi.fn(),
}));

beforeEach(() => {
  h.jar.clear();
  h.visitors.clear();
  h.journey.length = 0;
  h.consents.length = 0;
  insertRun.mockClear();
});

describe("acceptV4Consent", () => {
  it("writes one C1 row with its wording version", async () => {
    expect(await acceptV4Consent("zu")).toBe("session-1");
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

describe("startRun source", () => {
  it("puts kyknet on the run when she arrived via /kyknet", async () => {
    h.jar.set("mandi_src", "/kyknet|staging.joinmandi.com");
    await acceptV4Consent("en");
    expect(await startRun()).toEqual(expect.any(String));
    expect(insertRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ source: "kyknet", visitor_id: h.jar.get("mandi_vid") }),
    );
  });

  it("uses the stored first touch, not a later cookie", async () => {
    h.jar.set("mandi_src", "/fb|joinmandi.com");
    await acceptV4Consent("en");
    h.jar.set("mandi_src", "/share|joinmandi.com");
    await startRun();
    expect(insertRun).toHaveBeenCalledWith({}, expect.objectContaining({ source: "fb" }));
  });

  it("falls back to the cookie when she has no visitor yet", async () => {
    h.jar.set("mandi_src", "/rooirose|joinmandi.com");
    await startRun();
    expect(insertRun).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ source: "rooirose", visitor_id: null }),
    );
  });
});
