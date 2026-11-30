import { beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie and the
// role lookup beneath them are faked. The preview reads no database.
type Claims = { sub: string; email: string | null; mfa: boolean };

const h = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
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
vi.mock("@/server/integrations/ses-mailer", () => ({ getMailer: () => ({ send: vi.fn() }) }));

import { previewEmail } from "./email-preview";

function signIn(role: string, mfa: boolean) {
  h.session.claims = { sub: "u1", email: null, mfa };
  h.account.role = role;
}

beforeEach(() => {
  h.session.claims = null;
  vi.unstubAllEnvs();
});

describe("previewEmail", () => {
  it("refuses a signed-out visitor, a member, and an admin without MFA", async () => {
    await expect(previewEmail("welcome", "en")).rejects.toThrow("Not authenticated");
    signIn("member", true);
    await expect(previewEmail("welcome", "en")).rejects.toThrow("Admin access required");
    signIn("admin", false);
    await expect(previewEmail("welcome", "en")).rejects.toThrow("MFA required");
  });

  it("renders a template with sample fields for an admin with MFA", async () => {
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    signIn("admin", true);
    const p = await previewEmail("thank-you", "en");
    expect(p).toMatchObject({
      template: "thank-you",
      written: "en",
      status: "written",
      from: "Mandi <hello@joinmandi.com>",
      replyTo: "hello@joinmandi.com",
      subject: "Thank you. You helped start something.",
    });
    expect(p.html).toContain('src="https://staging.joinmandi.co.za/brand/mandi-v4-logo.png"');
    expect(p.text).toContain("In May 2027");
    expect(p.testTo).toEqual({ dev: "dev@joinmandi.com", extra: null });
  });

  it("shows the Afrikaans as machine-drafted, and EMAIL_REPLY_TO as the reply address", async () => {
    vi.stubEnv("EMAIL_REPLY_TO", "team@joinmandi.com");
    vi.stubEnv("EMAIL_TEST_TO", "busi@joinmandi.com");
    signIn("admin", true);
    const p = await previewEmail("welcome", "af");
    expect(p).toMatchObject({ written: "af", status: "machine-drafted", replyTo: "team@joinmandi.com" });
    expect(p.testTo).toEqual({ dev: "dev@joinmandi.com", extra: "busi@joinmandi.com" });
  });

  it("refuses an unknown template or language", async () => {
    signIn("admin", true);
    await expect(previewEmail("nope", "en")).rejects.toThrow("Unknown template");
    await expect(previewEmail("welcome", "fr")).rejects.toThrow("Unknown template");
  });
});
