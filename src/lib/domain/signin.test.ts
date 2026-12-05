import { describe, expect, it } from "vitest";
import {
  STEP_PATH,
  amrFor,
  cleanTotpCode,
  clientIpFrom,
  extraSecurityChoice,
  groupSecret,
  isStaffRole,
  looksLikeEmail,
  mePathWith,
  mustSetUpApp,
  nativeSigninOn,
  normaliseEmail,
  otpauthUri,
  outcomeFor,
  passwordProblems,
  safeNext,
  securityNotice,
} from "./signin";

describe("outcomeFor", () => {
  it("finishes when Cognito returned tokens", () => {
    expect(outcomeFor({ hasTokens: true })).toEqual({ kind: "done" });
  });

  it.each([
    ["SOFTWARE_TOKEN_MFA", "mfa"],
    ["MFA_SETUP", "setupMfa"],
    ["NEW_PASSWORD_REQUIRED", "newPassword"],
  ] as const)("sends %s to the %s page", (challengeName, step) => {
    expect(outcomeFor({ challengeName, hasTokens: false })).toEqual({ kind: "step", step });
  });

  it.each(["SMS_MFA", "SELECT_MFA_TYPE", "CUSTOM_CHALLENGE", "EMAIL_OTP", undefined])(
    "does not handle %s",
    (challengeName) => {
      expect(outcomeFor({ challengeName, hasTokens: false })).toEqual({ kind: "unsupported" });
    },
  );

  it("every step has a page under /signin", () => {
    for (const path of Object.values(STEP_PATH)) expect(path.startsWith("/signin/")).toBe(true);
  });
});

describe("amrFor", () => {
  it("records MFA only when a TOTP code was answered", () => {
    expect(amrFor(true)).toContain("SOFTWARE_TOKEN_MFA");
    expect(amrFor(false)).toEqual(["PASSWORD"]);
  });
});

describe("safeNext", () => {
  it.each(["/admin", "/my-journey?x=1"])("keeps %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each(["//evil.example", "/\\evil.example", "https://evil.example", "", null, 3])(
    "refuses %s",
    (value) => {
      expect(safeNext(value)).toBe("/my-journey");
    },
  );
});

describe("email and code input", () => {
  it("normalises an email", () => {
    expect(normaliseEmail("  Busi@JoinMandi.com ")).toBe("busi@joinmandi.com");
    expect(normaliseEmail(null)).toBe("");
  });

  it("accepts a plain email only", () => {
    expect(looksLikeEmail("a@b.co")).toBe(true);
    expect(looksLikeEmail("a b@c.co")).toBe(false);
    expect(looksLikeEmail("nope")).toBe(false);
    expect(looksLikeEmail(`${"a".repeat(250)}@b.co`)).toBe(false);
  });

  it("takes six digits, with or without a space", () => {
    expect(cleanTotpCode("123456")).toBe("123456");
    expect(cleanTotpCode("123 456")).toBe("123456");
    expect(cleanTotpCode("12345")).toBeNull();
    expect(cleanTotpCode("12345a")).toBeNull();
    expect(cleanTotpCode(undefined)).toBeNull();
  });
});

describe("passwordProblems", () => {
  it("matches the pool policy", () => {
    expect(passwordProblems("Abcdefghijk1")).toEqual([]);
    expect(passwordProblems("Abc1")).toEqual(["short"]);
    expect(passwordProblems("ABCDEFGHIJK1")).toEqual(["lower"]);
    expect(passwordProblems("abcdefghijk1")).toEqual(["upper"]);
    expect(passwordProblems("Abcdefghijkl")).toEqual(["number"]);
  });
});

describe("otpauthUri", () => {
  it("builds the link an authenticator app reads", () => {
    expect(
      otpauthUri({ issuer: "Mandi", account: "busi+staff@joinmandi.com", secret: "ABCDEF234567" }),
    ).toBe(
      "otpauth://totp/Mandi:busi%2Bstaff%40joinmandi.com?secret=ABCDEF234567&issuer=Mandi&algorithm=SHA1&digits=6&period=30",
    );
  });

  it("groups the text key in fours", () => {
    expect(groupSecret("ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
    expect(groupSecret("ABCDEFGH")).toBe("ABCD EFGH");
  });
});

describe("clientIpFrom", () => {
  it("takes the address Caddy appended, not one the client sent", () => {
    expect(clientIpFrom("6.6.6.6, 41.0.0.1")).toBe("41.0.0.1");
    expect(clientIpFrom("41.0.0.1")).toBe("41.0.0.1");
    expect(clientIpFrom(null)).toBe("unknown");
    expect(clientIpFrom("")).toBe("unknown");
  });
});

describe("nativeSigninOn", () => {
  it("is on unless exactly 'false'", () => {
    for (const value of [undefined, "", "true", "TRUE", "1"]) {
      expect(nativeSigninOn(value)).toBe(true);
    }
    expect(nativeSigninOn("false")).toBe(false);
  });
});

describe("two-factor: optional for members, required for staff", () => {
  it.each([
    ["member", false],
    ["clinician", true],
    ["admin", true],
    ["superadmin", true],
    [null, false],
    ["", false],
  ])("%s is staff: %s", (role, staff) => {
    expect(isStaffRole(role)).toBe(staff);
  });

  it("makes staff set up an app when Cognito let them in without a code", () => {
    expect(mustSetUpApp({ staff: true, passedTotp: false })).toBe(true);
    expect(mustSetUpApp({ staff: true, passedTotp: true })).toBe(false);
    expect(mustSetUpApp({ staff: false, passedTotp: false })).toBe(false);
  });

  it("offers a member add or turn off, and never offers staff turn off", () => {
    expect(extraSecurityChoice({ appOn: false, staff: false })).toBe("add");
    expect(extraSecurityChoice({ appOn: true, staff: false })).toBe("turnOff");
    expect(extraSecurityChoice({ appOn: true, staff: true })).toBe("required");
  });

  it("reads only the notes it knows from the query", () => {
    expect(securityNotice("on")).toBe("on");
    expect(securityNotice("signInAgain")).toBe("signInAgain");
    expect(securityNotice("<script>")).toBeNull();
    expect(securityNotice(undefined)).toBeNull();
    expect(mePathWith("off")).toBe("/my-journey/me?security=off");
  });
});
