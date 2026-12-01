import { describe, expect, it, vi } from "vitest";

// The data layer is faked with a tiny in-memory outbox that follows the same
// rules as the SQL: claim moves pending → sending, mark only touches sending.
type Row = {
  id: number;
  idempotency_key: string;
  template: string;
  language_code: string;
  to_address: string | null;
  params?: Record<string, string> | null;
  status: string;
  attempts: number;
  last_error?: string;
};
type Attachment = { filename: string; content_type: "application/pdf"; content: Uint8Array };
const h = vi.hoisted(() => ({ rows: [] as Row[], attachments: new Map<string, Attachment[]>() }));

// Like the table: attachments only for a waiting results email; the trigger
// that deletes them on sent/failed is mirrored in markEmailSent/Failed.
vi.mock("@/server/data/email-attachments", () => ({
  insertEmailAttachment: async (_db: unknown, key: string, _position: number, a: Attachment) => {
    const row = h.rows.find((r) => r.idempotency_key === key);
    if (!row || row.template !== "results" || row.status !== "pending") throw new Error("attachment refused");
    h.attachments.set(key, [...(h.attachments.get(key) ?? []), a]);
  },
  attachmentsFor: async (_db: unknown, key: string) => h.attachments.get(key) ?? [],
}));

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
    if (r.status === "sending") Object.assign(r, { status: "sent", to_address: null, params: null });
    h.attachments.delete(r.idempotency_key);
  },
  markEmailFailed: async (_db: unknown, id: number, code: string, opts: { final?: boolean } = {}) => {
    const r = h.rows.find((x) => x.id === id)!;
    if (opts.final) {
      Object.assign(r, { status: "failed", to_address: null, params: null, last_error: code });
      h.attachments.delete(r.idempotency_key);
      return "failed";
    }
    Object.assign(r, { status: "pending", last_error: code });
    return "retry";
  },
}));
vi.mock("@/server/db/withUser", () => ({ withService: (fn: (db: unknown) => unknown) => fn({}) }));
vi.mock("@/server/integrations/ses-mailer", () => ({ getMailer: () => ({ send: vi.fn() }) }));

import { dispatchEmails, queueEmail, testRecipients } from "./email";
import { EmailParamsError } from "@/lib/domain/email-fields";
import type { OutgoingEmail } from "@/server/integrations/mailer";

const origin = "https://staging.joinmandi.co.za";

function fakeMailer(ok = true) {
  return {
    send: vi.fn(async (_email: OutgoingEmail) =>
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
    expect(res).toEqual({ claimed: 1, sent: 0, retry: 1, failed: 0, lastError: "Throttling" });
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

describe("Stage 2c: fields, layout and headers", () => {
  const meet = {
    doctorName: "Naidoo",
    doctorFullName: "Priya Naidoo",
    town: "Durbanville",
    doctorLanguages: "English",
    doctorIntro: "I have worked with women in midlife for twelve years.",
    feeFrom: "650",
    bookingUrl: "https://calendly.com/mandi-naidoo/30min",
    signedBy: "Hermi",
  };

  it("refuses to queue an unknown or health-looking field", async () => {
    h.rows = [];
    vi.stubEnv("APP_URL", origin);
    await expect(
      queueEmail({} as never, { key: "x1", template: "meet-doctor", lang: "en", to: "a@x.co", params: { ...meet, score: "64" } }),
    ).rejects.toThrow(EmailParamsError);
    await expect(
      queueEmail({} as never, { key: "x2", template: "meet-doctor", lang: "en", to: "a@x.co", params: { ...meet, town: "Night sweats" } }),
    ).rejects.toThrow(EmailParamsError);
    expect(h.rows).toHaveLength(0);
    vi.unstubAllEnvs();
  });

  it("check 2c.4: sends HTML and text with the sender name, Reply-To and List-Unsubscribe, then clears address and params", async () => {
    h.rows = [];
    vi.stubEnv("APP_URL", origin);
    await queueEmail({} as never, { key: "m1", template: "meet-doctor", lang: "en", to: "her@x.co", params: meet });
    expect(h.rows[0].params).toEqual(meet);
    const mailer = fakeMailer();
    expect(await dispatchEmails({}, { mailer, service })).toEqual({ claimed: 1, sent: 1, retry: 0, failed: 0 });
    const sent = mailer.send.mock.calls[0][0];
    expect(sent).toMatchObject({
      to: "her@x.co",
      fromName: "Mandi",
      replyTo: "hello@joinmandi.com",
      subject: "Meet your Mandi doctor, Dr Naidoo",
    });
    expect(sent.html).toContain("<!DOCTYPE html>");
    expect(sent.text).toContain("We've matched you with Dr Priya Naidoo");
    expect(sent.headers).toEqual([
      {
        name: "List-Unsubscribe",
        value: `<mailto:hello@joinmandi.com?subject=Stop%20these%20emails>, <${origin}/email-preferences>`,
      },
    ]);
    expect(h.rows[0]).toMatchObject({ status: "sent", to_address: null, params: null });
    vi.unstubAllEnvs();
  });

  it("takes Reply-To from EMAIL_REPLY_TO", async () => {
    h.rows = [];
    vi.stubEnv("EMAIL_REPLY_TO", "team@joinmandi.com");
    await queueEmail({} as never, { key: "r1", template: "ses-test", lang: "en", to: "a@x.co" });
    const mailer = fakeMailer();
    await dispatchEmails({}, { mailer, service });
    expect(mailer.send.mock.calls[0][0].replyTo).toBe("team@joinmandi.com");
    vi.unstubAllEnvs();
  });

  it("a row whose fields can't render fails at once, cleared, and nothing of it is logged", async () => {
    h.rows = [
      {
        id: 1,
        idempotency_key: "bad",
        template: "meet-doctor",
        language_code: "en",
        to_address: "her@x.co",
        params: { ...meet, doctorIntro: "We will talk about your HRT dose." },
        status: "pending",
        attempts: 0,
      },
    ];
    const spies = [vi.spyOn(console, "error"), vi.spyOn(console, "log"), vi.spyOn(console, "warn")].map((s) =>
      s.mockImplementation(() => {}),
    );
    const mailer = fakeMailer();
    expect(await dispatchEmails({}, { mailer, service })).toEqual({ claimed: 1, sent: 0, retry: 0, failed: 1, lastError: "InvalidParams" });
    expect(mailer.send).not.toHaveBeenCalled();
    expect(h.rows[0]).toMatchObject({ status: "failed", to_address: null, params: null, last_error: "InvalidParams" });
    const logged = spies.flatMap((s) => s.mock.calls.flat()).join(" ");
    expect(logged).not.toContain("HRT");
    expect(logged).not.toContain("her@x.co");
    spies.forEach((s) => s.mockRestore());
  });
});

describe("the results email and its PDF", () => {
  const pdf = { filename: "My-Mandi-results.pdf", content_type: "application/pdf" as const, content: new Uint8Array([37, 80, 68, 70]) };

  it("check 4.4: sends the PDF as an attachment, with no health data in the body, then deletes the PDF", async () => {
    h.rows = [];
    h.attachments.clear();
    vi.stubEnv("APP_URL", origin);
    await queueEmail({} as never, {
      key: "res-1",
      template: "results",
      lang: "af",
      to: "her@x.co",
      params: { joinUrl: `${origin}/join/language` },
      attachments: [pdf],
    });
    expect(h.attachments.get("res-1")).toHaveLength(1);
    const mailer = fakeMailer();
    expect(await dispatchEmails({ key: "res-1" }, { mailer, service })).toMatchObject({ sent: 1 });
    const sent = mailer.send.mock.calls[0][0];
    expect(sent.subject).toBe("Jou Mandi-uitslae is hier");
    expect(sent.attachments).toEqual([{ filename: "My-Mandi-results.pdf", contentType: "application/pdf", content: pdf.content }]);
    // Fixed copy only: no score, percentage or symptom (the HTML has CSS widths in %).
    expect(sent.text).not.toMatch(/MenoScore|\d%|hot flush|warm gloede/i);
    expect(sent.html).not.toMatch(/MenoScore|hot flush|warm gloede/i);
    expect(h.attachments.has("res-1")).toBe(false);
    vi.unstubAllEnvs();
  });

  it("no other template takes an attachment", async () => {
    h.rows = [];
    await expect(
      queueEmail({} as never, { key: "w-1", template: "blanket-kept", lang: "en", to: "a@x.co", attachments: [pdf] }),
    ).rejects.toThrow(/takes no attachments/);
    expect(h.rows).toHaveLength(0);
  });

  it("a results email whose PDF is missing is never sent", async () => {
    h.rows = [];
    h.attachments.clear();
    vi.stubEnv("APP_URL", origin);
    await queueEmail({} as never, { key: "res-2", template: "results", lang: "en", to: "her@x.co", params: { joinUrl: `${origin}/join` } });
    const mailer = fakeMailer();
    expect(await dispatchEmails({}, { mailer, service })).toEqual({
      claimed: 1,
      sent: 0,
      retry: 0,
      failed: 1,
      lastError: "NoAttachment",
    });
    expect(mailer.send).not.toHaveBeenCalled();
    expect(h.rows[0]).toMatchObject({ status: "failed", to_address: null, last_error: "NoAttachment" });
    vi.unstubAllEnvs();
  });
});

describe("testRecipients", () => {
  it("is dev@, plus EMAIL_TEST_TO only when it is one plain address", () => {
    expect(testRecipients(undefined)).toEqual({ dev: "dev@joinmandi.com", extra: null });
    expect(testRecipients(" busi@joinmandi.com ")).toEqual({ dev: "dev@joinmandi.com", extra: "busi@joinmandi.com" });
    expect(testRecipients("a@b.co, c@d.co").extra).toBeNull();
    expect(testRecipients("Busi <busi@joinmandi.com>").extra).toBeNull();
    expect(testRecipients("not an address").extra).toBeNull();
    expect(testRecipients("DEV@joinmandi.com").extra).toBeNull();
  });
});
