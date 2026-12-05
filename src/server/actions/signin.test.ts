import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingSignin } from "@/server/auth/signin-state";

// Cognito, the cookies and the session writer are faked; the real attempt
// limiter and the real domain rules run.
const h = vi.hoisted(() => ({
  forwardedFor: "41.0.0.1" as string | null,
  pending: null as PendingSignin | null,
  startPasswordSignIn: vi.fn(),
  answerTotp: vi.fn(),
  answerNewPassword: vi.fn(),
  associateTotp: vi.fn(),
  verifyTotpAndFinish: vi.fn(),
  associateTotpForAccount: vi.fn(),
  verifyTotpForAccount: vi.fn(),
  setMemberPassword: vi.fn(),
  confirmMemberEmail: vi.fn(async (_sub: string) => {}),
  findUserByEmail: vi.fn(),
  markResetLinkUsed: vi.fn(),
  queueEmail: vi.fn(async (_db: unknown, _args: Record<string, unknown>) => true),
  dispatchEmails: vi.fn(async (_opts: { key: string }) => ({})),
  steps: [] as string[],
  startUserSession: vi.fn(async (_input: { sub: string; email: string | null; amr: string[] }) => {}),
  /** web.users role for uuid-1; a function so a test can make the lookup fail. */
  role: (() => "member") as () => string | null,
  groups: [] as string[],
}));

vi.mock("next/headers", () => ({
  headers: () => new Headers(h.forwardedFor ? { "x-forwarded-for": h.forwardedFor } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/auth/signin-state", () => ({
  readPendingSignin: async () => h.pending,
  savePendingSignin: async (pending: PendingSignin) => {
    h.pending = pending;
  },
  clearPendingSignin: async () => {
    h.pending = null;
  },
}));
vi.mock("@/server/auth/cognito", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/auth/cognito")>();
  return {
    groupsFromClaims: real.groupsFromClaims,
    roleFromGroups: real.roleFromGroups,
    verifyIdTokenSignature: async () => ({
      sub: "uuid-1",
      email: "busi@joinmandi.com",
      ...(h.groups.length > 0 ? { "cognito:groups": h.groups } : {}),
    }),
  };
});
vi.mock("@/server/auth/user-session", () => ({ startUserSession: h.startUserSession }));
vi.mock("@/server/auth/cognito-native", () => ({
  startPasswordSignIn: h.startPasswordSignIn,
  answerTotp: h.answerTotp,
  answerNewPassword: h.answerNewPassword,
  associateTotp: h.associateTotp,
  verifyTotpAndFinish: h.verifyTotpAndFinish,
  associateTotpForAccount: h.associateTotpForAccount,
  verifyTotpForAccount: h.verifyTotpForAccount,
  setMemberPassword: h.setMemberPassword,
  confirmMemberEmail: h.confirmMemberEmail,
  cognitoErrorName: (e: unknown) => (e instanceof Error ? e.name : "UnknownError"),
}));

vi.mock("@/server/db/withUser", () => ({
  withUser: async (_who: unknown, fn: (db: unknown) => unknown) => fn({}),
  withService: async (fn: (db: unknown) => unknown) => {
    h.steps.push("begin");
    try {
      const out = await fn({});
      h.steps.push("commit");
      return out;
    } catch (error) {
      h.steps.push("rollback");
      throw error;
    }
  },
}));
vi.mock("@/server/data/users", () => ({
  findUserByEmail: h.findUserByEmail,
  getUserAccount: async () => {
    const role = h.role();
    return role ? { role, email: "busi@joinmandi.com" } : null;
  },
}));
vi.mock("@/server/data/password-resets", () => ({ markResetLinkUsed: h.markResetLinkUsed }));
vi.mock("@/server/email", () => ({
  queueEmail: h.queueEmail,
  dispatchEmails: h.dispatchEmails,
  emailContext: () => ({ origin: "https://staging.joinmandi.co.za" }),
}));

import { resetAttempts } from "@/server/auth/attempts";
import { passwordResetToken, readPasswordResetToken } from "@/server/auth/password-reset-link";
import {
  chooseNewPassword,
  finishAppSetup,
  requestPasswordReset,
  resetPassword,
  signInWithPassword,
  submitSigninCode,
} from "./signin";

const PASSWORD = "Correct-Horse-9";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function cognitoError(name: string, message = "Incorrect username or password.") {
  return Object.assign(new Error(message), { name });
}

/** Runs an action and reports either its returned state or where it redirected. */
async function run(promise: Promise<unknown>): Promise<{ state?: unknown; redirect?: string }> {
  try {
    return { state: await promise };
  } catch (error) {
    const path = (error as { path?: string }).path;
    if (path) return { redirect: path };
    throw error;
  }
}

const password = (email = "busi@joinmandi.com", next = "/admin") =>
  run(signInWithPassword({}, form({ email, password: PASSWORD, next })));

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  vi.stubEnv("NATIVE_SIGNIN_ENABLED", "true");
  vi.stubEnv("SESSION_SECRET", "s".repeat(40));
  h.steps = [];
  h.queueEmail.mockClear();
  h.dispatchEmails.mockClear();
  h.confirmMemberEmail.mockClear();
  resetAttempts();
  h.pending = null;
  h.forwardedFor = "41.0.0.1";
  h.role = () => "member";
  h.groups = [];
  for (const fn of [
    h.startPasswordSignIn,
    h.answerTotp,
    h.answerNewPassword,
    h.associateTotp,
    h.verifyTotpAndFinish,
    h.associateTotpForAccount,
    h.verifyTotpForAccount,
    h.setMemberPassword,
    h.findUserByEmail,
    h.markResetLinkUsed,
    h.startUserSession,
  ]) {
    fn.mockReset();
  }
  warn.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

/** Nothing she typed may reach the logs or the returned state. */
function expectNoSecretsLeaked(...results: unknown[]) {
  const logged = JSON.stringify(warn.mock.calls);
  for (const secret of [PASSWORD, "busi@joinmandi.com", "123456", "Brand-New-Pass-1"]) {
    expect(logged).not.toContain(secret);
    expect(JSON.stringify(results)).not.toContain(secret);
  }
}

describe("flag", () => {
  it("does nothing when NATIVE_SIGNIN_ENABLED is false", async () => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", "false");
    expect(await password()).toEqual({ state: { error: "unavailable" } });
    expect(h.startPasswordSignIn).not.toHaveBeenCalled();
  });
});

describe("email and password", () => {
  it.each(["NotAuthorizedException", "UserNotFoundException", "UserNotConfirmedException"])(
    "shows one generic message for %s",
    async (name) => {
      h.startPasswordSignIn.mockRejectedValue(cognitoError(name));
      const result = await password();
      expect(result).toEqual({ state: { error: "invalid" } });
      expectNoSecretsLeaked(result);
    },
  );

  it("refuses a malformed email without asking Cognito, with the same message", async () => {
    const result = await run(signInWithPassword({}, form({ email: "nope", password: PASSWORD })));
    expect(result).toEqual({ state: { error: "invalid" } });
    expect(h.startPasswordSignIn).not.toHaveBeenCalled();
  });

  it("passes the normalised email to Cognito", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    await password("  Busi@JoinMandi.com ");
    expect(h.startPasswordSignIn).toHaveBeenCalledWith("busi@joinmandi.com", PASSWORD);
  });

  it("reports Cognito's own throttling as too many attempts", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("TooManyRequestsException"));
    expect(await password()).toEqual({ state: { error: "tooMany" } });
  });

  it("shows a neutral message for anything else", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("InternalErrorException"));
    expect(await password()).toEqual({ state: { error: "unavailable" } });
  });

  it("refuses a challenge it does not handle", async () => {
    h.startPasswordSignIn.mockResolvedValue({ challengeName: "SMS_MFA", session: "S1" });
    expect(await password()).toEqual({ state: { error: "unavailable" } });
    expect(h.pending).toBeNull();
    expect(h.startUserSession).not.toHaveBeenCalled();
  });
});

describe("attempt limits", () => {
  it("blocks an email after 5 failures, before asking Cognito", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    for (let i = 0; i < 5; i += 1) {
      h.forwardedFor = `41.0.0.${i + 10}`;
      expect(await password()).toEqual({ state: { error: "invalid" } });
    }
    h.forwardedFor = "41.0.0.99";
    expect(await password()).toEqual({ state: { error: "tooMany" } });
    expect(h.startPasswordSignIn).toHaveBeenCalledTimes(5);
    // Another email from the same new address is still allowed.
    expect(await password("other@joinmandi.com")).toEqual({ state: { error: "invalid" } });
  });

  it("blocks an unknown email the same way, so the limit says nothing about accounts", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("UserNotFoundException"));
    for (let i = 0; i < 5; i += 1) await password("nobody@example.com");
    expect(await password("nobody@example.com")).toEqual({ state: { error: "tooMany" } });
  });

  it("blocks an IP after 20 attempts across emails", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    for (let i = 0; i < 20; i += 1) await password(`person${i}@example.com`);
    expect(await password("fresh@example.com")).toEqual({ state: { error: "tooMany" } });
    h.forwardedFor = "41.0.0.2";
    expect(await password("fresh@example.com")).toEqual({ state: { error: "invalid" } });
  });

  it("uses the address Caddy appended, so a forged X-Forwarded-For can't dodge it", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    for (let i = 0; i < 20; i += 1) {
      h.forwardedFor = `10.9.${i}.1, 41.0.0.1`;
      await password(`person${i}@example.com`);
    }
    h.forwardedFor = "10.9.99.1, 41.0.0.1";
    expect(await password("fresh@example.com")).toEqual({ state: { error: "tooMany" } });
  });

  it("counts wrong codes against the email", async () => {
    h.startPasswordSignIn.mockResolvedValue({
      challengeName: "SOFTWARE_TOKEN_MFA",
      session: "S1",
      username: "uuid-1",
    });
    await password();
    h.answerTotp.mockRejectedValue(cognitoError("CodeMismatchException", "Invalid code"));
    for (let i = 0; i < 5; i += 1) {
      expect(await run(submitSigninCode({}, form({ code: "111111" })))).toEqual({
        state: { error: "code" },
      });
    }
    expect(await run(submitSigninCode({}, form({ code: "111111" })))).toEqual({
      state: { error: "tooMany" },
    });
    expect(h.answerTotp).toHaveBeenCalledTimes(5);
  });
});

describe("SOFTWARE_TOKEN_MFA", () => {
  beforeEach(() => {
    h.startPasswordSignIn.mockResolvedValue({
      challengeName: "SOFTWARE_TOKEN_MFA",
      session: "S1",
      username: "uuid-1",
    });
  });

  it("asks for the code, then writes the session with MFA recorded", async () => {
    expect(await password()).toEqual({ redirect: "/signin/code" });
    expect(h.pending).toEqual({
      step: "mfa",
      cognitoSession: "S1",
      username: "uuid-1",
      email: "busi@joinmandi.com",
      next: "/admin",
    });
    expect(JSON.stringify(h.pending)).not.toContain(PASSWORD);

    h.answerTotp.mockResolvedValue({ tokens: { idToken: "id.jwt", expiresIn: 3600 } });
    const result = await run(submitSigninCode({}, form({ code: "123 456" })));
    expect(result).toEqual({ redirect: "/admin" });
    expect(h.answerTotp).toHaveBeenCalledWith("S1", "uuid-1", "123456");
    expect(h.startUserSession).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: "uuid-1",
        email: "busi@joinmandi.com",
        amr: ["PASSWORD", "SOFTWARE_TOKEN_MFA"],
      }),
    );
    expect(h.pending).toBeNull();
    expectNoSecretsLeaked();
  });

  it("keeps the sign-in open after a wrong code", async () => {
    await password();
    h.answerTotp.mockRejectedValue(cognitoError("CodeMismatchException", "Invalid code"));
    expect(await run(submitSigninCode({}, form({ code: "123456" })))).toEqual({
      state: { error: "code" },
    });
    expect(h.pending?.step).toBe("mfa");
    expectNoSecretsLeaked();
  });

  it("refuses a code that isn't 6 digits without asking Cognito", async () => {
    await password();
    expect(await run(submitSigninCode({}, form({ code: "12ab" })))).toEqual({
      state: { error: "code" },
    });
    expect(h.answerTotp).not.toHaveBeenCalled();
  });

  it("starts again when Cognito's session has run out", async () => {
    await password();
    h.answerTotp.mockRejectedValue(cognitoError("NotAuthorizedException", "Invalid session"));
    expect(await run(submitSigninCode({}, form({ code: "123456" })))).toEqual({
      state: { error: "expired" },
    });
    expect(h.pending).toBeNull();
  });

  it("refuses a code with no sign-in in progress", async () => {
    expect(await run(submitSigninCode({}, form({ code: "123456" })))).toEqual({
      state: { error: "expired" },
    });
    expect(h.answerTotp).not.toHaveBeenCalled();
  });

  it("only goes to a same-site path afterwards", async () => {
    await run(signInWithPassword({}, form({ email: "a@b.co", password: PASSWORD, next: "//evil.example" })));
    expect(h.pending?.next).toBe("/my-journey");
  });
});

describe("invited staff: NEW_PASSWORD_REQUIRED, then MFA_SETUP", () => {
  beforeEach(async () => {
    h.startPasswordSignIn.mockResolvedValue({
      challengeName: "NEW_PASSWORD_REQUIRED",
      session: "S1",
      username: "uuid-1",
    });
    expect(await password()).toEqual({ redirect: "/signin/new-password" });
  });

  it("checks the two passwords match and meet the policy before asking Cognito", async () => {
    expect(
      await run(chooseNewPassword({}, form({ password: "Brand-New-Pass-1", confirm: "other" }))),
    ).toEqual({ state: { error: "passwordMismatch" } });
    expect(await run(chooseNewPassword({}, form({ password: "short", confirm: "short" })))).toEqual({
      state: { error: "weakPassword" },
    });
    expect(h.answerNewPassword).not.toHaveBeenCalled();
  });

  it("sets the password, sets up the app from our QR page, then signs in with MFA", async () => {
    h.answerNewPassword.mockResolvedValue({ challengeName: "MFA_SETUP", session: "S2" });
    h.associateTotp.mockResolvedValue({ secret: "TOTPSECRET", session: "S3" });

    const chosen = await run(
      chooseNewPassword({}, form({ password: "Brand-New-Pass-1", confirm: "Brand-New-Pass-1" })),
    );
    expect(chosen).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.answerNewPassword).toHaveBeenCalledWith("S1", "uuid-1", "Brand-New-Pass-1");
    expect(h.associateTotp).toHaveBeenCalledWith("S2");
    expect(h.pending).toMatchObject({
      step: "setupMfa",
      cognitoSession: "S3",
      totpSecret: "TOTPSECRET",
      username: "uuid-1",
    });
    expect(JSON.stringify(h.pending)).not.toContain("Brand-New-Pass-1");

    h.verifyTotpAndFinish.mockResolvedValue({ tokens: { idToken: "id.jwt", expiresIn: 3600 } });
    expect(await run(finishAppSetup({}, form({ code: "654321" })))).toEqual({ redirect: "/admin" });
    expect(h.verifyTotpAndFinish).toHaveBeenCalledWith("S3", "uuid-1", "654321");
    expect(h.startUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ amr: ["PASSWORD", "SOFTWARE_TOKEN_MFA"] }),
    );
    expect(h.pending).toBeNull();
    expectNoSecretsLeaked();
  });

  it("reports a password Cognito refuses as weak, without counting it as a failure", async () => {
    h.answerNewPassword.mockRejectedValue(cognitoError("InvalidPasswordException", "Password policy"));
    for (let i = 0; i < 6; i += 1) {
      expect(
        await run(chooseNewPassword({}, form({ password: "Brand-New-Pass-1", confirm: "Brand-New-Pass-1" }))),
      ).toEqual({ state: { error: "weakPassword" } });
    }
  });
});

describe("a member without an app (pool MFA is OPTIONAL)", () => {
  it("signs in with her password only, without MFA recorded, so the admin gate still refuses", async () => {
    h.startPasswordSignIn.mockResolvedValue({
      tokens: { idToken: "id.jwt", accessToken: "access.jwt", expiresIn: 3600 },
    });
    expect(await password("busi@joinmandi.com", "/my-journey")).toEqual({ redirect: "/my-journey" });
    expect(h.associateTotpForAccount).not.toHaveBeenCalled();
    expect(h.startUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ sub: "uuid-1", amr: ["PASSWORD"], accessToken: "access.jwt" }),
    );
    expect(h.pending).toBeNull();
  });
});

describe("staff without an app: made to set it up before anything else", () => {
  const tokens = { tokens: { idToken: "id.jwt", accessToken: "access.jwt", expiresIn: 3600 } };

  it.each(["admin", "clinician", "superadmin"])("sends %s to /signin/set-up-app with no session", async (role) => {
    h.role = () => role;
    h.startPasswordSignIn.mockResolvedValue(tokens);
    h.associateTotpForAccount.mockResolvedValue("TOTPSECRET");

    expect(await password()).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.startUserSession).not.toHaveBeenCalled();
    expect(h.associateTotpForAccount).toHaveBeenCalledWith("access.jwt");
    expect(h.pending).toMatchObject({
      step: "setupMfa",
      totpSecret: "TOTPSECRET",
      next: "/admin",
      account: { sub: "uuid-1", accessToken: "access.jwt", chosen: false },
    });
  });

  it("holds staff by Cognito group too, before web.users says so", async () => {
    h.groups = ["admin"];
    h.startPasswordSignIn.mockResolvedValue(tokens);
    h.associateTotpForAccount.mockResolvedValue("TOTPSECRET");
    expect(await password()).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.startUserSession).not.toHaveBeenCalled();
  });

  it("stops the sign-in when the role can't be read", async () => {
    h.role = () => {
      throw Object.assign(new Error("db down"), { name: "DatabaseError" });
    };
    h.startPasswordSignIn.mockResolvedValue(tokens);
    expect(await password()).toEqual({ state: { error: "unavailable" } });
    expect(h.startUserSession).not.toHaveBeenCalled();
  });

  it("turns the app on with the first code, then writes the session with MFA", async () => {
    h.role = () => "admin";
    h.startPasswordSignIn.mockResolvedValue(tokens);
    h.associateTotpForAccount.mockResolvedValue("TOTPSECRET");
    await password();

    h.verifyTotpForAccount.mockRejectedValueOnce(cognitoError("EnableSoftwareTokenMFAException", "Code mismatch"));
    expect(await run(finishAppSetup({}, form({ code: "111111" })))).toEqual({ state: { error: "code" } });
    expect(h.startUserSession).not.toHaveBeenCalled();
    expect(h.pending?.step).toBe("setupMfa");

    h.verifyTotpForAccount.mockResolvedValue(undefined);
    expect(await run(finishAppSetup({}, form({ code: "654 321" })))).toEqual({ redirect: "/admin" });
    expect(h.verifyTotpForAccount).toHaveBeenLastCalledWith("access.jwt", "654321");
    expect(h.startUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ sub: "uuid-1", amr: ["PASSWORD", "SOFTWARE_TOKEN_MFA"] }),
    );
    expect(h.pending).toBeNull();
    expectNoSecretsLeaked();
  });

  it("asks staff who have an app for a code, and records MFA", async () => {
    h.role = () => "admin";
    h.startPasswordSignIn.mockResolvedValue({ challengeName: "SOFTWARE_TOKEN_MFA", session: "S1", username: "uuid-1" });
    expect(await password()).toEqual({ redirect: "/signin/code" });
    h.answerTotp.mockResolvedValue(tokens);
    expect(await run(submitSigninCode({}, form({ code: "123456" })))).toEqual({ redirect: "/admin" });
    expect(h.associateTotpForAccount).not.toHaveBeenCalled();
    expect(h.startUserSession).toHaveBeenCalledWith(
      expect.objectContaining({ amr: ["PASSWORD", "SOFTWARE_TOKEN_MFA"] }),
    );
  });

  it("invited staff choose a password, then set up the app", async () => {
    h.role = () => "clinician";
    h.startPasswordSignIn.mockResolvedValue({ challengeName: "NEW_PASSWORD_REQUIRED", session: "S1", username: "uuid-1" });
    await password();
    h.answerNewPassword.mockResolvedValue(tokens);
    h.associateTotpForAccount.mockResolvedValue("TOTPSECRET");
    expect(
      await run(chooseNewPassword({}, form({ password: "Brand-New-Pass-1", confirm: "Brand-New-Pass-1" }))),
    ).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.startUserSession).not.toHaveBeenCalled();
  });
});

describe("sign-in and password reset have separate limits", () => {
  const askReset = (email = "busi@joinmandi.com") => run(requestPasswordReset({}, form({ email })));

  it("six reset requests for her email don't block her signing in", async () => {
    h.findUserByEmail.mockResolvedValue(null);
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await askReset());
    expect(results.at(-1)).toEqual({ state: { error: "tooMany" } });
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    expect(await password()).toEqual({ state: { error: "invalid" } });
    expect(h.startPasswordSignIn).toHaveBeenCalledTimes(1);
  });

  it("six wrong passwords don't stop her asking for a reset link", async () => {
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    for (let i = 0; i < 5; i++) await password();
    expect(await password()).toEqual({ state: { error: "tooMany" } });
    h.findUserByEmail.mockResolvedValue(null);
    expect(await askReset()).toEqual({ state: { sent: true } });
  });

  it("keeps today's numbers for each: 20 per IP, then 5 per email", async () => {
    h.findUserByEmail.mockResolvedValue(null);
    h.startPasswordSignIn.mockRejectedValue(cognitoError("NotAuthorizedException"));
    for (let i = 0; i < 20; i++) await password(`person${i}@example.com`);
    expect(await password("fresh@example.com")).toEqual({ state: { error: "tooMany" } });
    // The same IP can still ask for reset links, up to its own 20.
    for (let i = 0; i < 20; i++) expect(await askReset(`person${i}@example.com`)).toEqual({ state: { sent: true } });
    expect(await askReset("fresh@example.com")).toEqual({ state: { error: "tooMany" } });
  });
});

describe("forgot password (Stage 5): Mandi's own reset link", () => {
  const SUB = "0f1e2d3c-4b5a-4968-8776-655443322110";
  const reset = (fields: Record<string, string>) => run(resetPassword({}, form(fields)));
  const good = () => ({ token: passwordResetToken(SUB).token, password: "Brand-New-Pass-1", confirm: "Brand-New-Pass-1" });

  it("queues a signed one-hour link in her language, even if she never confirmed her email", async () => {
    h.findUserByEmail.mockResolvedValue({ id: SUB, email: "busi@joinmandi.com", language_code: "af" });
    expect(await run(requestPasswordReset({}, form({ email: "Busi@JoinMandi.com" })))).toEqual({ state: { sent: true } });
    expect(h.findUserByEmail).toHaveBeenCalledWith({}, "busi@joinmandi.com");
    const args = h.queueEmail.mock.calls[0][1] as { key: string; template: string; lang: string; to: string; params: { resetUrl: string } };
    expect(args).toMatchObject({ template: "password-reset", lang: "af", to: "busi@joinmandi.com" });
    expect(args.key).toMatch(/^password-reset:[A-Za-z0-9-]+$/);
    const url = new URL(args.params.resetUrl);
    expect(url.origin + url.pathname).toBe("https://staging.joinmandi.co.za/signin/reset");
    expect(readPasswordResetToken(url.searchParams.get("token"))?.sub).toBe(SUB);
    expect(h.dispatchEmails).toHaveBeenCalledWith({ key: args.key });
    expect(h.startPasswordSignIn).not.toHaveBeenCalled();
  });

  it("says sent for an unknown email too, and sends nothing", async () => {
    h.findUserByEmail.mockResolvedValue(null);
    expect(await run(requestPasswordReset({}, form({ email: "nobody@example.com" })))).toEqual({ state: { sent: true } });
    expect(h.queueEmail).not.toHaveBeenCalled();
    expect(h.dispatchEmails).not.toHaveBeenCalled();
  });

  it("asks for a real email, and caps links per address", async () => {
    expect(await run(requestPasswordReset({}, form({ email: "busi" })))).toEqual({ state: { error: "email" } });
    h.findUserByEmail.mockResolvedValue(null);
    const results = [];
    for (let i = 0; i < 7; i++) results.push(await run(requestPasswordReset({}, form({ email: "busi@joinmandi.com" }))));
    expect(results.at(-1)).toEqual({ state: { error: "tooMany" } });
  });

  it("sets the new password once, in the transaction that uses the link, and confirms her email", async () => {
    h.markResetLinkUsed.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    h.setMemberPassword.mockResolvedValue(undefined);
    const fields = good();
    expect(await reset(fields)).toEqual({ redirect: "/signin?reset=1" });
    expect(h.setMemberPassword).toHaveBeenCalledWith(SUB, "Brand-New-Pass-1");
    expect(h.steps).toEqual(["begin", "commit"]);
    expect(h.confirmMemberEmail).toHaveBeenCalledWith(SUB);
    // The same link again: used.
    expect(await reset(fields)).toEqual({ state: { error: "link" } });
    expect(h.setMemberPassword).toHaveBeenCalledTimes(1);
  });

  it("leaves the link usable when Cognito refuses the password", async () => {
    h.markResetLinkUsed.mockResolvedValue(true);
    h.setMemberPassword.mockRejectedValue(cognitoError("InvalidPasswordException", "Password did not conform"));
    expect(await reset(good())).toEqual({ state: { error: "weakPassword" } });
    expect(h.steps).toEqual(["begin", "rollback"]);
    expectNoSecretsLeaked();
  });

  it("refuses a link that isn't ours, a mismatch and a weak password before touching anything", async () => {
    expect(await reset({ ...good(), token: "forged-token-1234567890" })).toEqual({ state: { error: "link" } });
    expect(await reset({ ...good(), confirm: "other" })).toEqual({ state: { error: "passwordMismatch" } });
    expect(await reset({ ...good(), password: "short", confirm: "short" })).toEqual({ state: { error: "weakPassword" } });
    expect(h.markResetLinkUsed).not.toHaveBeenCalled();
    expect(h.setMemberPassword).not.toHaveBeenCalled();
  });
});
