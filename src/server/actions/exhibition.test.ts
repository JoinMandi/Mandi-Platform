import { beforeEach, describe, expect, it, vi } from "vitest";

const { insert, queue, tx } = vi.hoisted(() => ({
  insert: vi.fn<(db: unknown, row: Record<string, unknown>) => Promise<boolean>>(
    async () => true,
  ),
  queue: vi.fn<(db: unknown, args: Record<string, unknown>) => Promise<boolean>>(async () => true),
  tx: { db: { tx: true } },
}));

vi.mock("@/server/db/withUser", () => ({
  withAnon: (fn: (db: unknown) => Promise<unknown>) => fn(tx.db),
}));
vi.mock("@/server/data/exhibition-signups", () => ({ insertExhibitionSignup: insert }));
vi.mock("@/server/email", () => ({ queueEmail: queue }));

import { submitExhibitionSignup } from "./exhibition";

const base = {
  email: "her@example.com",
  languageCode: "af",
  menoScore: 57,
  scoreBand: "moderate" as const,
  answers: { "1": 3, "2": 2, "99": 1 },
  consent: true,
};

beforeEach(() => {
  insert.mockClear();
  queue.mockClear();
  insert.mockResolvedValue(true);
});

describe("submitExhibitionSignup", () => {
  it("roadmap: keeps the full blanket, tags the source, sends no email", async () => {
    const res = await submitExhibitionSignup({ ...base, source: "roadmap" });
    expect(res).toEqual({ saved: true, queued: false });
    const row = insert.mock.calls[0][1];
    expect(row.source).toBe("roadmap");
    expect(row.answers).toEqual(base.answers);
    expect(queue).not.toHaveBeenCalled();
  });

  it("exhibition (default): curated answers only, email queued in the same transaction", async () => {
    const res = await submitExhibitionSignup(base);
    expect(res).toEqual({ saved: true, queued: true });
    const row = insert.mock.calls[0][1];
    expect(row.source).toBe("exhibition");
    expect(Object.keys(row.answers as object)).not.toContain("99");
    expect(queue).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toBe(tx.db);
    expect(queue.mock.calls[0][0]).toBe(tx.db);
    const args = queue.mock.calls[0][1];
    // Only the template, language and address: no score, band or answers.
    expect(Object.keys(args).sort()).toEqual(["key", "lang", "template", "to"]);
    expect(args).toMatchObject({ template: "blanket-kept", lang: "af", to: "her@example.com" });
  });

  it("exhibition: no email is queued when the signup isn't saved", async () => {
    insert.mockResolvedValue(false);
    const res = await submitExhibitionSignup(base);
    expect(res).toEqual({ saved: false, queued: false });
    expect(queue).not.toHaveBeenCalled();
  });

  it("exhibition: a failed queue rolls the signup back with it", async () => {
    queue.mockRejectedValueOnce(new Error("db down"));
    const res = await submitExhibitionSignup(base);
    expect(res).toEqual({ saved: false, queued: false });
  });

  it("no consent: stores nothing", async () => {
    const res = await submitExhibitionSignup({
      ...base,
      consent: false,
      source: "roadmap",
    });
    expect(res).toEqual({ saved: false, queued: false });
    expect(insert).not.toHaveBeenCalled();
  });
});
