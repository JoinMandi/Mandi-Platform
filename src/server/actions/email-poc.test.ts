import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie, the role
// lookup and the outbox beneath them are faked.
type Claims = { sub: string; email: string | null; mfa: boolean };

const h = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  queueEmail: vi.fn(async (_db: unknown, _args: Record<string, unknown>) => true),
  dispatchEmails: vi.fn(async (_opts: unknown) => ({ claimed: 1, sent: 1, retry: 0, failed: 0 })),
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
vi.mock("@/server/email", () => ({ queueEmail: h.queueEmail, dispatchEmails: h.dispatchEmails }));

import { sendSesTestEmail } from "./email-poc";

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

  it("reports a failed send", async () => {
    signIn("admin", true);
    h.dispatchEmails.mockResolvedValue({ claimed: 1, sent: 0, retry: 1, failed: 0 });
    expect(await sendSesTestEmail()).toEqual({ ok: false, error: "failed" });
  });
});
