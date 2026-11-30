import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie, the role
// lookup and the outbox beneath them are faked.
type Claims = { sub: string; email: string | null; mfa: boolean };

const h = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  queueEmail: vi.fn(async (_db: unknown, _args: Record<string, unknown>) => true),
  dispatchEmails: vi.fn(async (_opts: unknown) => ({ claimed: 1, sent: 1, retry: 0, failed: 0 })),
  extra: null as string | null,
}));

vi.mock("@/server/auth/session", () => ({
  getSession: async () => ({ user: h.session.claims ?? undefined }),
  isExpired: () => false,
  isMfa: (c: Claims | null | undefined) => !!c?.mfa,
}));
vi.mock("@/server/data/users", () => ({
  getUserAccount: async () => ({ role: h.account.role, email: null }),
}));
vi.mock("@/server/db/withUser", () => ({
  withUser: (_ctx: unknown, fn: (db: unknown) => unknown) => fn({}),
  withService: (fn: (db: unknown) => unknown) => fn({ service: true }),
}));
vi.mock("@/server/email", () => ({
  queueEmail: h.queueEmail,
  dispatchEmails: h.dispatchEmails,
  emailContext: () => ({ origin: "https://staging.joinmandi.co.za" }),
  testRecipients: () => ({ dev: "dev@joinmandi.com", extra: h.extra }),
}));

import { sendSesTestEmail } from "./email-poc";

type Attachment = { filename: string; content_type: string; content: Uint8Array };

function signIn(role: string, mfa: boolean) {
  h.session.claims = { sub: "u1", email: null, mfa };
  h.account.role = role;
}

function expectNothingQueued() {
  expect(h.queueEmail).not.toHaveBeenCalled();
  expect(h.dispatchEmails).not.toHaveBeenCalled();
}

beforeEach(() => {
  h.session.claims = null;
  h.account.role = "member";
  h.queueEmail.mockClear();
  h.extra = null;
  h.dispatchEmails.mockClear();
  h.dispatchEmails.mockResolvedValue({ claimed: 1, sent: 1, retry: 0, failed: 0 });
  vi.stubEnv("SES_POC_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("sendSesTestEmail", () => {
  it("refuses a signed-out visitor", async () => {
    await expect(sendSesTestEmail()).rejects.toThrow("Not authenticated");
    expectNothingQueued();
  });

  it.each(["member", "clinician"])("refuses a %s, even with MFA", async (role) => {
    signIn(role, true);
    await expect(sendSesTestEmail()).rejects.toThrow("Admin access required");
    expectNothingQueued();
  });

  it.each(["admin", "superadmin"])("refuses an %s without MFA", async (role) => {
    signIn(role, false);
    await expect(sendSesTestEmail()).rejects.toThrow("MFA required");
    expectNothingQueued();
  });

  it.each(["", "false", "1", "TRUE"])("queues nothing when the flag is %j", async (flag) => {
    vi.stubEnv("SES_POC_ENABLED", flag);
    signIn("admin", true);
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "off" });
    expectNothingQueued();
  });

  it.each(["admin", "superadmin"])("queues and sends the one test email for an %s with MFA", async (role) => {
    signIn(role, true);
    expect(await sendSesTestEmail()).toEqual({ ok: true });
    expect(h.queueEmail).toHaveBeenCalledTimes(1);
    const args = h.queueEmail.mock.calls[0][1];
    expect(args).toMatchObject({ template: "ses-test", to: "dev@joinmandi.com" });
    expect(h.dispatchEmails).toHaveBeenCalledWith({ key: args.key });
  });

  it("reports a failed send with the row's reason", async () => {
    signIn("admin", true);
    h.dispatchEmails.mockResolvedValue({ claimed: 1, sent: 0, retry: 0, failed: 1, lastError: "NoAttachment" } as never);
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "failed", reason: "NoAttachment" });
  });

  it("says NotSent when the row has no reason", async () => {
    signIn("admin", true);
    h.dispatchEmails.mockResolvedValue({ claimed: 0, sent: 0, retry: 0, failed: 0 });
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "failed", reason: "NotSent" });
  });

  it.each(["en", "af", "zu", "xh"])("attaches a sample four-page results PDF in %s", async (lang) => {
    signIn("admin", true);
    expect(await sendSesTestEmail("results", lang)).toEqual({ ok: true });
    const attachments = h.queueEmail.mock.calls[0][1].attachments as Attachment[];
    expect(attachments).toHaveLength(1);
    expect(attachments[0]).toMatchObject({
      filename: lang === "af" ? "My-Mandi-uitslae.pdf" : "My-Mandi-results.pdf",
      content_type: "application/pdf",
    });
    expect((await PDFDocument.load(attachments[0].content)).getPageCount()).toBe(4);
  });

  it("attaches nothing to the other templates", async () => {
    signIn("admin", true);
    await sendSesTestEmail("welcome", "en");
    expect(h.queueEmail.mock.calls[0][1].attachments).toBeUndefined();
  });

  it.each(["results", "welcome", "meet-doctor", "thank-you"])(
    "sends %s with its sample fields, to dev@ only",
    async (template) => {
      signIn("admin", true);
      expect(await sendSesTestEmail(template, "af")).toEqual({ ok: true });
      const args = h.queueEmail.mock.calls[0][1];
      expect(args).toMatchObject({ template, lang: "af", to: "dev@joinmandi.com" });
      expect(Object.keys(args.params as object).length).toBeGreaterThan(0);
    },
  );

  it.each([
    ["an unknown template", "score-report", "en"],
    ["an unknown language", "welcome", "fr"],
    ["a non-string", 42 as never, "en"],
  ])("refuses %s", async (_label, template, lang) => {
    signIn("admin", true);
    expect(await sendSesTestEmail(template, lang)).toEqual({ ok: false, error: "invalid", reason: "Invalid" });
    expectNothingQueued();
  });

  it("sends to the EMAIL_TEST_TO address when the admin picks it", async () => {
    signIn("admin", true);
    h.extra = "busi@joinmandi.com";
    expect(await sendSesTestEmail("welcome", "en", "extra")).toEqual({ ok: true });
    expect(h.queueEmail.mock.calls[0][1]).toMatchObject({ template: "welcome", to: "busi@joinmandi.com" });
  });

  it("defaults to dev@ even when EMAIL_TEST_TO is set", async () => {
    signIn("admin", true);
    h.extra = "busi@joinmandi.com";
    expect(await sendSesTestEmail("welcome", "en")).toEqual({ ok: true });
    expect(h.queueEmail.mock.calls[0][1]).toMatchObject({ to: "dev@joinmandi.com" });
  });

  it.each([
    ["extra with no EMAIL_TEST_TO", "extra"],
    ["an address from the browser", "someone@example.com"],
    ["anything else", "all"],
  ])("refuses %s", async (_label, recipient) => {
    signIn("admin", true);
    expect(await sendSesTestEmail("welcome", "en", recipient)).toEqual({
      ok: false,
      error: "invalid",
      reason: "InvalidRecipient",
    });
    expectNothingQueued();
  });

  it("the extra address still needs an admin with MFA and the flag", async () => {
    h.extra = "busi@joinmandi.com";
    signIn("admin", false);
    await expect(sendSesTestEmail("welcome", "en", "extra")).rejects.toThrow("MFA required");
    signIn("admin", true);
    vi.stubEnv("SES_POC_ENABLED", "false");
    expect(await sendSesTestEmail("welcome", "en", "extra")).toEqual({ ok: false, error: "off" });
    expectNothingQueued();
  });
});
