import { beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyMoveError } from "@/lib/domain/journey";

const h = vi.hoisted(() => ({
  events: [] as { id: number; visitor_id: string; from_step: string | null; step: string }[],
}));

vi.mock("@/server/db/withUser", () => ({
  withService: (fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/journey-events", () => ({
  lockVisitorJourney: async () => {},
  lastJourneyEvent: async (_db: unknown, id: string) =>
    [...h.events].reverse().find((e) => e.visitor_id === id) ?? null,
  insertJourneyEvent: async (_db: unknown, e: Omit<(typeof h.events)[number], "id">) => {
    const row = { id: h.events.length + 1, ...e };
    h.events.push(row);
    return row;
  },
}));

import { recordJoined, recordJourneyStep } from "./journey-events";

const visitor = { visitor_id: "v-1", price_group: "A" as const };

beforeEach(() => {
  h.events.length = 0;
});

describe("recordJourneyStep", () => {
  it("keeps the first event when she repeats her current step", async () => {
    await recordJoined(visitor);
    const first = await recordJourneyStep(visitor, "paywall_seen");
    const again = await recordJourneyStep(visitor, "paywall_seen");
    expect(first.recorded).toBe(true);
    expect(again).toEqual({ recorded: false, event: first.event });
    expect(h.events.map((e) => e.step)).toEqual(["joined", "paywall_seen"]);
  });

  it("treats a webhook retry of paid as a no-op", async () => {
    await recordJoined(visitor);
    await recordJourneyStep(visitor, "paywall_seen");
    await recordJourneyStep(visitor, "paid");
    expect((await recordJourneyStep(visitor, "paid")).recorded).toBe(false);
    expect(h.events.filter((e) => e.step === "paid")).toHaveLength(1);
  });

  it("appends a reschedule", async () => {
    await recordJoined(visitor);
    for (const step of ["paywall_seen", "paid", "matched", "booked"] as const) {
      await recordJourneyStep(visitor, step);
    }
    const again = await recordJourneyStep(visitor, "booked");
    expect(again.recorded).toBe(true);
    expect(again.event.from_step).toBe("booked");
  });

  it("throws on a move that is not allowed and writes nothing", async () => {
    await recordJoined(visitor);
    await expect(recordJourneyStep(visitor, "paid")).rejects.toThrow(JourneyMoveError);
    expect(h.events).toHaveLength(1);
  });

  it("writes joined once", async () => {
    await recordJoined(visitor);
    await recordJourneyStep(visitor, "paywall_seen");
    await recordJoined(visitor);
    expect(h.events.map((e) => e.step)).toEqual(["joined", "paywall_seen"]);
  });
});
