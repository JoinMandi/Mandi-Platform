import { beforeEach, describe, expect, it, vi } from "vitest";

const VISITOR = "88888888-8888-4888-8888-888888888881";

const h = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  consents: [] as Record<string, unknown>[],
  queued: [] as Record<string, unknown>[],
  dispatched: [] as unknown[],
  recent: 0,
  failQueue: false,
}));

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
vi.mock("@/server/data/visitors", () => ({
  findVisitor: async (_db: unknown, id: string) => (id === VISITOR ? { visitor_id: VISITOR, price_group: "A" } : null),
}));
vi.mock("@/server/data/consents", () => ({
  insertConsentRecord: async (_db: unknown, record: Record<string, unknown>) => {
    h.consents.push(record);
    return "c-1";
  },
  countVisitorConsentsSince: async () => h.recent,
}));
vi.mock("@/server/email", () => ({
  emailContext: () => ({ origin: "https://staging.joinmandi.co.za" }),
  queueEmail: async (_db: unknown, args: Record<string, unknown>) => {
    if (h.failQueue) throw new Error("db down");
    h.queued.push(args);
    return true;
  },
  dispatchEmails: async (opts: unknown) => {
    h.dispatched.push(opts);
    return { claimed: 1, sent: 1, retry: 0, failed: 0 };
  },
}));

import { emailMyResults } from "./results-email";
import { questions } from "@/lib/domain/questions";

function answers(): Record<string, unknown> {
  const out: Record<string, unknown> = { "1": 50 };
  for (const q of questions) if (q.type === "scale") out[String(q.id)] = 2;
  return out;
}

const ok = { email: "Her@Example.com ", lang: "af", tickResearch: true, tickHear: true, answers: answers() };

beforeEach(() => {
  h.jar.clear();
  h.jar.set("mandi_vid", VISITOR);
  h.consents.length = 0;
  h.queued.length = 0;
  h.dispatched.length = 0;
  h.recent = 0;
  h.failQueue = false;
});

describe("Email me my results", () => {
  it("writes C6 in her language, queues the results email with a four-page PDF, and sends it", async () => {
    expect(await emailMyResults(ok)).toEqual({ ok: true });

    expect(h.consents).toHaveLength(1);
    expect(h.consents[0]).toMatchObject({
      consent_code: "C6",
      wording_version: "C6-2026-11-30c",
      language_code: "af",
      visitor_id: VISITOR,
    });
    // Her address is not in the consent row.
    expect(JSON.stringify(h.consents[0])).not.toContain("example.com");

    expect(h.queued).toHaveLength(1);
    const q = h.queued[0] as {
      key: string;
      template: string;
      lang: string;
      to: string;
      params: Record<string, string>;
      attachments: { filename: string; content_type: string; content: Uint8Array }[];
    };
    expect(q).toMatchObject({ template: "results", lang: "af", to: "her@example.com" });
    expect(q.params).toEqual({ joinUrl: "https://staging.joinmandi.co.za/join/language" });
    expect(q.attachments).toHaveLength(1);
    expect(q.attachments[0].filename).toBe("My-Mandi-uitslae.pdf");
    expect(Buffer.from(q.attachments[0].content.slice(0, 5)).toString()).toBe("%PDF-");
    expect(h.dispatched).toEqual([{ key: q.key }]);
  });

  it.each([
    ["the first tick missing", { tickResearch: false }, "ticks"],
    ["the second tick missing", { tickHear: false }, "ticks"],
    ["a bad address", { email: "not-an-address" }, "email"],
    ["no answers", { answers: {} }, "answers"],
  ])("refuses with %s and writes nothing", async (_label, change, error) => {
    expect(await emailMyResults({ ...ok, ...change })).toEqual({ ok: false, error });
    expect(h.consents).toHaveLength(0);
    expect(h.queued).toHaveLength(0);
  });

  it("refuses without her visitor (no C1 on this device)", async () => {
    h.jar.clear();
    expect(await emailMyResults(ok)).toEqual({ ok: false, error: "visitor" });
    expect(h.queued).toHaveLength(0);
  });

  it("stops after three a day", async () => {
    h.recent = 3;
    expect(await emailMyResults(ok)).toEqual({ ok: false, error: "limit" });
    expect(h.consents).toHaveLength(0);
  });

  it("a failure logs a code only, never her address or answers", async () => {
    h.failQueue = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await emailMyResults(ok)).toEqual({ ok: false, error: "failed" });
    const logged = spy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("example.com");
    expect(logged).not.toContain("MenoScore");
    spy.mockRestore();
  });

  it("an unknown PDF language becomes English", async () => {
    await emailMyResults({ ...ok, lang: "fr" });
    expect(h.consents[0]).toMatchObject({ language_code: "en" });
    expect((h.queued[0] as { lang: string }).lang).toBe("en");
  });
});
