import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/server/auth";
import type { PendingSignin } from "@/server/auth/signin-state";

// Cognito, the cookies and the session are faked; the real domain rules and
// the real set-up-app action run, so Me → set-up-app → Me is one journey.
const h = vi.hoisted(() => ({
  user: null as SessionUser | null,
  sealed: null as { accessToken?: string; expiresAt: number } | null,
  pending: null as PendingSignin | null,
  appOn: false,
  appCodeOn: vi.fn(),
  associateTotpForAccount: vi.fn(),
  verifyTotpForAccount: vi.fn(),
  turnOffAppCode: vi.fn(),
  startUserSession: vi.fn(async (_input: Record<string, unknown>) => {}),
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: () => new Headers({ "x-forwarded-for": "41.0.0.1" }) }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/auth", () => ({ getSessionUser: async () => h.user }));
vi.mock("@/server/auth/session", () => ({ getSession: async () => ({ user: h.sealed }) }));
vi.mock("@/server/auth/signin-state", () => ({
  readPendingSignin: async () => h.pending,
  savePendingSignin: async (pending: PendingSignin) => {
    h.pending = pending;
  },
  clearPendingSignin: async () => {
    h.pending = null;
  },
}));
vi.mock("@/server/auth/user-session", () => ({ startUserSession: h.startUserSession }));
vi.mock("@/server/auth/cognito-native", () => ({
  appCodeOn: h.appCodeOn,
  associateTotpForAccount: h.associateTotpForAccount,
  verifyTotpForAccount: h.verifyTotpForAccount,
  turnOffAppCode: h.turnOffAppCode,
  cognitoErrorName: (e: unknown) => (e instanceof Error ? e.name : "UnknownError"),
}));
vi.mock("@/server/auth/signin-flow", () => ({ advanceSignin: vi.fn() }));
vi.mock("@/server/data/users", () => ({}));
vi.mock("@/server/data/password-resets", () => ({}));
vi.mock("@/server/db/withUser", () => ({}));
vi.mock("@/server/email", () => ({}));

import { resetAttempts } from "@/server/auth/attempts";
import { addSigninApp, turnOffSigninApp } from "./security";
import { finishAppSetup } from "./signin";

async function run(promise: Promise<unknown>): Promise<{ state?: unknown; redirect?: string }> {
  try {
    return { state: await promise };
  } catch (error) {
    const path = (error as { path?: string }).path;
    if (path) return { redirect: path };
    throw error;
  }
}

function codeForm(code: string): FormData {
  const data = new FormData();
  data.set("code", code);
  return data;
}

const member = (mfa: boolean): SessionUser => ({ id: "uuid-1", email: "busi@joinmandi.com", role: "member", mfa });
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  vi.stubEnv("NATIVE_SIGNIN_ENABLED", "true");
  resetAttempts();
  h.user = member(false);
  h.sealed = { accessToken: "access.jwt", expiresAt: 1_900_000_000 };
  h.pending = null;
  h.appOn = false;
  h.appCodeOn.mockReset().mockImplementation(async () => h.appOn);
  h.associateTotpForAccount.mockReset().mockResolvedValue("TOTPSECRET");
  h.verifyTotpForAccount.mockReset().mockImplementation(async () => {
    h.appOn = true;
  });
  h.turnOffAppCode.mockReset().mockImplementation(async () => {
    h.appOn = false;
  });
  h.startUserSession.mockClear();
  h.revalidatePath.mockClear();
  warn.mockClear();
});

describe("Me: add a sign-in code from an app", () => {
  it("goes through the set-up-app page and back to Me, with her session now carrying MFA", async () => {
    expect(await run(addSigninApp())).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.associateTotpForAccount).toHaveBeenCalledWith("access.jwt");
    expect(h.pending).toMatchObject({
      step: "setupMfa",
      totpSecret: "TOTPSECRET",
      next: "/my-journey/me?security=on",
      account: { sub: "uuid-1", accessToken: "access.jwt", expiresAt: 1_900_000_000, chosen: true },
    });
    expect(h.startUserSession).not.toHaveBeenCalled();

    expect(await run(finishAppSetup({}, codeForm("123456")))).toEqual({ redirect: "/my-journey/me?security=on" });
    expect(h.verifyTotpForAccount).toHaveBeenCalledWith("access.jwt", "123456");
    expect(h.startUserSession).toHaveBeenCalledWith({
      sub: "uuid-1",
      email: "busi@joinmandi.com",
      amr: ["PASSWORD", "SOFTWARE_TOKEN_MFA"],
      accessToken: "access.jwt",
      expiresAt: 1_900_000_000,
    });
    expect(h.appOn).toBe(true);
    expect(h.pending).toBeNull();
  });

  it("does not turn the app on from a wrong code", async () => {
    await run(addSigninApp());
    h.verifyTotpForAccount.mockRejectedValue(Object.assign(new Error("x"), { name: "CodeMismatchException" }));
    expect(await run(finishAppSetup({}, codeForm("111111")))).toEqual({ state: { error: "code" } });
    expect(h.startUserSession).not.toHaveBeenCalled();
    expect(h.appOn).toBe(false);
  });

  it("asks her to sign in again when the session holds no access token", async () => {
    h.sealed = { expiresAt: 1_900_000_000 };
    expect(await run(addSigninApp())).toEqual({ redirect: "/my-journey/me?security=signInAgain" });
    expect(h.associateTotpForAccount).not.toHaveBeenCalled();
  });

  it("does nothing when her app is already on", async () => {
    h.appOn = true;
    expect(await run(addSigninApp())).toEqual({ redirect: "/my-journey/me" });
    expect(h.associateTotpForAccount).not.toHaveBeenCalled();
  });

  it("says so when Cognito fails, and logs the error name only", async () => {
    h.associateTotpForAccount.mockRejectedValue(Object.assign(new Error("access.jwt bad"), { name: "InternalErrorException" }));
    expect(await run(addSigninApp())).toEqual({ redirect: "/my-journey/me?security=error" });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("access.jwt");
  });

  it("sends a signed-out visitor to sign in", async () => {
    h.user = null;
    expect(await run(addSigninApp())).toEqual({ redirect: "/auth/login?next=%2Fmy-journey%2Fme" });
  });
});

describe("Me: turn off", () => {
  it("turns her app off from a session that passed a code", async () => {
    h.appOn = true;
    h.user = member(true);
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me?security=off" });
    expect(h.turnOffAppCode).toHaveBeenCalledWith("access.jwt");
    expect(h.appOn).toBe(false);
    expect(h.revalidatePath).toHaveBeenCalledWith("/my-journey/me");
  });

  it("asks her to sign in again when the session holds no access token", async () => {
    h.appOn = true;
    h.user = member(true);
    h.sealed = { expiresAt: 1_900_000_000 };
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me?security=signInAgain" });
    expect(h.turnOffAppCode).not.toHaveBeenCalled();
    expect(h.appOn).toBe(true);
  });

  it("asks her to sign in again when Cognito refuses her access token", async () => {
    h.appOn = true;
    h.user = member(true);
    h.turnOffAppCode.mockRejectedValue(Object.assign(new Error("Access Token has expired"), { name: "NotAuthorizedException" }));
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me?security=signInAgain" });
    expect(h.appOn).toBe(true);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("access.jwt");
  });

  it("says so when Cognito fails for another reason", async () => {
    h.appOn = true;
    h.user = member(true);
    h.turnOffAppCode.mockRejectedValue(Object.assign(new Error("x"), { name: "InternalErrorException" }));
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me?security=error" });
  });

  it("refuses from a password-only session", async () => {
    h.appOn = true;
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me?security=signInAgain" });
    expect(h.turnOffAppCode).not.toHaveBeenCalled();
  });

  it.each(["admin", "clinician", "superadmin"] as const)("never turns it off for %s", async (role) => {
    h.appOn = true;
    h.user = { ...member(true), role };
    expect(await run(turnOffSigninApp())).toEqual({ redirect: "/my-journey/me" });
    expect(h.turnOffAppCode).not.toHaveBeenCalled();
  });
});
