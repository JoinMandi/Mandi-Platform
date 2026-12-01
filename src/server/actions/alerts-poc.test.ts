import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts and the real Make adapter run; only the
// session cookie, the role lookup, its transaction and the network (fetch) are faked.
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
}));

import { sendAlertTest } from "./alerts-poc";

const WEBHOOK = "https://hook.eu1.make.com/abc123";
const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("Accepted"));

function signIn(role: string, mfa: boolean) {
  h.session.claims = { sub: "u1", email: null, mfa };
  h.account.role = role;
}

beforeEach(() => {
  h.session.claims = null;
  h.account.role = "member";
  fetchMock.mockClear();
  fetchMock.mockResolvedValue(new Response("Accepted"));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("MAKE_ALERTS_POC_ENABLED", "true");
  vi.stubEnv("MAKE_ALERTS_WEBHOOK_URL", WEBHOOK);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sendAlertTest", () => {
  it("refuses a signed-out visitor", async () => {
    await expect(sendAlertTest()).rejects.toThrow("Not authenticated");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["member", "clinician"])("refuses a %s, even with MFA", async (role) => {
    signIn(role, true);
    await expect(sendAlertTest()).rejects.toThrow("Admin access required");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an admin without MFA", async () => {
    signIn("admin", false);
    await expect(sendAlertTest()).rejects.toThrow("MFA required");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["", "false", "1", "TRUE"])("posts nothing when the flag is %j", async (flag) => {
    vi.stubEnv("MAKE_ALERTS_POC_ENABLED", flag);
    signIn("admin", true);
    expect(await sendAlertTest()).toEqual({ ok: false, error: "off" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["admin", "superadmin"])("posts the fixed test alert for an %s with MFA", async (role) => {
    signIn(role, true);
    expect(await sendAlertTest()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(WEBHOOK);
    expect(JSON.parse(init?.body as string)).toEqual({ text: "New member to match with a doctor. P-0001, R149 group, English." });
  });

  it("reports Make's status code, not its reply", async () => {
    fetchMock.mockResolvedValue(new Response("Scenario is off", { status: 400 }));
    signIn("admin", true);
    expect(await sendAlertTest()).toEqual({ ok: false, error: "failed", reason: "http_400" });
  });

  it("reports a missing webhook URL without calling out", async () => {
    vi.stubEnv("MAKE_ALERTS_WEBHOOK_URL", "https://evil.test/x");
    signIn("admin", true);
    expect(await sendAlertTest()).toEqual({ ok: false, error: "failed", reason: "no_webhook_url" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
