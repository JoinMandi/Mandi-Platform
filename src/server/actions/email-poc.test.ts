import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie, the role
// lookup and the SES call beneath them are faked.
type Claims = { sub: string; email: string | null; mfa: boolean };

const h = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  sendSesEmail: vi.fn(async () => true),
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
}));
vi.mock("@/server/ses", () => ({ sendSesEmail: h.sendSesEmail }));

import { sendSesTestEmail } from "./email-poc";

function signIn(role: string, mfa: boolean) {
  h.session.claims = { sub: "u1", email: null, mfa };
  h.account.role = role;
}

beforeEach(() => {
  h.session.claims = null;
  h.account.role = "member";
  h.sendSesEmail.mockClear();
  h.sendSesEmail.mockResolvedValue(true);
  vi.stubEnv("SES_POC_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("sendSesTestEmail", () => {
  it("refuses a signed-out visitor", async () => {
    await expect(sendSesTestEmail()).rejects.toThrow("Not authenticated");
    expect(h.sendSesEmail).not.toHaveBeenCalled();
  });

  it.each(["member", "clinician"])("refuses a %s, even with MFA", async (role) => {
    signIn(role, true);
    await expect(sendSesTestEmail()).rejects.toThrow("Admin access required");
    expect(h.sendSesEmail).not.toHaveBeenCalled();
  });

  it.each(["admin", "superadmin"])("refuses an %s without MFA", async (role) => {
    signIn(role, false);
    await expect(sendSesTestEmail()).rejects.toThrow("MFA required");
    expect(h.sendSesEmail).not.toHaveBeenCalled();
  });

  it.each(["", "false", "1", "TRUE"])("sends nothing when the flag is %j", async (flag) => {
    vi.stubEnv("SES_POC_ENABLED", flag);
    signIn("admin", true);
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "off" });
    expect(h.sendSesEmail).not.toHaveBeenCalled();
  });

  it.each(["admin", "superadmin"])("sends the one email to Busi for an %s with MFA", async (role) => {
    signIn(role, true);
    expect(await sendSesTestEmail()).toEqual({ ok: true });
    expect(h.sendSesEmail).toHaveBeenCalledTimes(1);
    expect(h.sendSesEmail).toHaveBeenCalledWith(
      expect.objectContaining({ from: "Mandi <hello@joinmandi.com>", to: "busi@joinmandi.com" }),
    );
  });

  it("reports a failed send", async () => {
    signIn("admin", true);
    h.sendSesEmail.mockResolvedValue(false);
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "failed" });
  });
});
