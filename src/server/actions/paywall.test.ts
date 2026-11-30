import { beforeEach, describe, expect, it, vi } from "vitest";

const VISITOR = "88888888-8888-4888-8888-888888888881";

const h = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  journey: [] as { visitor_id: string; from_step: string | null; step: string; meta?: Record<string, unknown> }[],
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (h.jar.has(name) ? { name, value: h.jar.get(name)! } : undefined),
    set: () => {},
  }),
}));
vi.mock("@/server/db/withUser", () => ({
  withUser: (_u: unknown, fn: (db: unknown) => unknown) => fn({}),
  withService: (fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/visitors", () => ({
  findVisitor: async (_db: unknown, id: string) => (id === VISITOR ? { visitor_id: VISITOR, price_group: "B" } : null),
}));
vi.mock("@/server/data/journey-events", () => ({
  lockVisitorJourney: async () => {},
  lastJourneyEvent: async (_db: unknown, id: string) => [...h.journey].reverse().find((e) => e.visitor_id === id) ?? null,
  insertJourneyEvent: async (_db: unknown, e: (typeof h.journey)[number]) => {
    h.journey.push(e);
    return { id: h.journey.length, ...e };
  },
}));

import { declinePaywall, markPaywallSeen } from "./paywall";

const steps = () => h.journey.map((e) => e.step);

beforeEach(() => {
  h.jar.clear();
  h.jar.set("mandi_vid", VISITOR);
  h.journey.length = 0;
  h.journey.push({ visitor_id: VISITOR, from_step: null, step: "joined" });
});

describe("the paywall records paywall_seen", () => {
  it("once, however often she opens it", async () => {
    await markPaywallSeen();
    await markPaywallSeen();
    expect(steps()).toEqual(["joined", "paywall_seen"]);
    expect(h.journey[1]).toMatchObject({ from_step: "joined", price_group: "B" });
  });

  it("again after she said Not now", async () => {
    await markPaywallSeen();
    await declinePaywall("later");
    await markPaywallSeen();
    expect(steps()).toEqual(["joined", "paywall_seen", "declined", "paywall_seen"]);
  });

  it("nothing for a visitor who has paid, or without a visitor", async () => {
    h.journey.push({ visitor_id: VISITOR, from_step: "paywall_seen", step: "paid" });
    await markPaywallSeen();
    expect(steps()).toEqual(["joined", "paid"]);
    h.jar.clear();
    await markPaywallSeen();
    expect(steps()).toEqual(["joined", "paid"]);
  });
});

describe("Not now (check 4.6)", () => {
  it("records declined with her reason code", async () => {
    await markPaywallSeen();
    await declinePaywall("too_expensive");
    expect(h.journey.at(-1)).toMatchObject({ step: "declined", from_step: "paywall_seen", meta: { reason: "too_expensive" } });
  });

  it("records declined with no reason when she skips, or sends something that isn't a reason", async () => {
    await markPaywallSeen();
    await declinePaywall(null);
    expect(h.journey.at(-1)).toMatchObject({ step: "declined", meta: {} });
    await markPaywallSeen();
    await declinePaywall("I can't afford it, my email is her@example.com");
    expect(h.journey.at(-1)).toMatchObject({ step: "declined", meta: {} });
  });

  it("writes nothing when she hasn't seen the paywall, and never throws", async () => {
    await declinePaywall("later");
    expect(steps()).toEqual(["joined"]);
  });
});
