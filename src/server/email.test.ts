import { describe, expect, it, vi } from "vitest";

// The data layer is faked with a tiny in-memory outbox that follows the same
// rules as the SQL: claim moves pending → sending, mark only touches sending.
type Row = {
  id: number;
  idempotency_key: string;
  template: "ses-test" | "blanket-kept";
  language_code: string;
  to_address: string | null;
  status: string;
  attempts: number;
  last_error?: string;
};
const h = vi.hoisted(() => ({ rows: [] as Row[] }));

vi.mock("@/server/data/email-outbox", () => ({
  enqueueEmail: async (_db: unknown, r: Omit<Row, "id" | "status" | "attempts">) => {
    if (h.rows.some((x) => x.idempotency_key === r.idempotency_key)) return false;
    h.rows.push({ ...r, id: h.rows.length + 1, status: "pending", attempts: 0 });
    return true;
  },
  claimPendingEmails: async (_db: unknown, limit: number, key?: string) => {
    const picked = h.rows
      .filter((r) => r.status === "pending" && (!key || r.idempotency_key === key) && r.attempts === 0)
      .slice(0, limit);
    for (const r of picked) {
      r.status = "sending";
      r.attempts++;
    }
    return picked.map((r) => ({ ...r }));
  },
  markEmailSent: async (_db: unknown, id: number) => {
    const r = h.rows.find((x) => x.id === id)!;
    if (r.status === "sending") Object.assign(r, { status: "sent", to_address: null });
  },
  markEmailFailed: async (_db: unknown, id: number, code: string) => {
    const r = h.rows.find((x) => x.id === id)!;
    Object.assign(r, { status: "pending", last_error: code });
    return "retry";
  },
}));
vi.mock("@/server/db/withUser", () => ({ withService: (fn: (db: unknown) => unknown) => fn({}) }));
vi.mock("@/server/integrations/ses-mailer", () => ({ getMailer: () => ({ send: vi.fn() }) }));

import { dispatchEmails, queueEmail } from "./email";

function fakeMailer(ok = true) {
  return {
    send: vi.fn(async (_email: { to: string; subject: string; text: string }) =>
      ok ? ({ ok: true, messageId: "m" } as const) : ({ ok: false, code: "Throttling" } as const),
    ),
  };
}
const service = <T,>(fn: (db: never) => Promise<T>) => fn({} as never);

describe("queueEmail", () => {
  it("queues once per idempotency key and falls back to English for an unknown language", async () => {
    h.rows = [];
    expect(await queueEmail({} as never, { key: "k1", template: "blanket-kept", lang: "fr", to: "a@x.co" })).toBe(true);
    expect(await queueEmail({} as never, { key: "k1", template: "blanket-kept", lang: "fr", to: "a@x.co" })).toBe(false);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0].language_code).toBe("en");
  });
});

describe("dispatchEmails", () => {
  it("sends each row once, even when the sweep runs twice", async () => {
    h.rows = [];
    await queueEmail({} as never, { key: "k1", template: "blanket-kept", lang: "af", to: "a@x.co" });
    const mailer = fakeMailer();
    const first = await dispatchEmails({}, { mailer, service });
    const second = await dispatchEmails({}, { mailer, service });
    expect(first).toEqual({ claimed: 1, sent: 1, retry: 0, failed: 0 });
    expect(second).toEqual({ claimed: 0, sent: 0, retry: 0, failed: 0 });
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(mailer.send.mock.calls[0][0].subject).toBe("Jou Mandi-kombers wag vir jou");
    expect(h.rows[0]).toMatchObject({ status: "sent", to_address: null });
  });

  it("puts a failed send back for a later sweep and records only the code", async () => {
    h.rows = [];
    await queueEmail({} as never, { key: "k2", template: "ses-test", lang: "en", to: "b@x.co" });
    const res = await dispatchEmails({}, { mailer: fakeMailer(false), service });
    expect(res).toEqual({ claimed: 1, sent: 0, retry: 1, failed: 0 });
    expect(h.rows[0]).toMatchObject({ status: "pending", last_error: "Throttling" });
  });

  it("with a key, sends only that row", async () => {
    h.rows = [];
    await queueEmail({} as never, { key: "a", template: "ses-test", lang: "en", to: "a@x.co" });
    await queueEmail({} as never, { key: "b", template: "ses-test", lang: "en", to: "b@x.co" });
    const mailer = fakeMailer();
    await dispatchEmails({ key: "b" }, { mailer, service });
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(mailer.send.mock.calls[0][0].to).toBe("b@x.co");
    expect(h.rows[0].status).toBe("pending");
  });
});
