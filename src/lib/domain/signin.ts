/**
 * Native sign-in (Stage 5a): the rules for moving through Cognito's
 * challenges on Mandi's own pages. Pure: no I/O, no Cognito SDK, no React.
 */

/** The pages a sign-in can be on after the email and password step. */
export type SigninStep = "mfa" | "setupMfa" | "newPassword";

/** Where a Cognito answer sends her next. */
export type SigninOutcome =
  | { kind: "done" }
  | { kind: "step"; step: SigninStep }
  | { kind: "unsupported" };

/** Cognito challenge name → our page. Anything else is not handled here. */
const STEP_FOR_CHALLENGE: Readonly<Record<string, SigninStep>> = {
  SOFTWARE_TOKEN_MFA: "mfa",
  MFA_SETUP: "setupMfa",
  NEW_PASSWORD_REQUIRED: "newPassword",
};

export function outcomeFor(response: {
  challengeName?: string;
  hasTokens: boolean;
}): SigninOutcome {
  if (response.hasTokens) return { kind: "done" };
  const step = response.challengeName
    ? STEP_FOR_CHALLENGE[response.challengeName]
    : undefined;
  return step ? { kind: "step", step } : { kind: "unsupported" };
}

/** Staff roles: every one of them signs in with a code from an app. */
export const STAFF_ROLES = ["clinician", "admin", "superadmin"] as const;

export function isStaffRole(role: string | null | undefined): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role ?? "");
}

/**
 * The pool's MFA is OPTIONAL (infra/identity.tf): Cognito hands out tokens
 * without a code to any account that has no app turned on. A member may sign
 * in like that. Staff may not: when Cognito signed staff in without a TOTP
 * code, they set up their app before they get a session.
 */
export function mustSetUpApp(input: { staff: boolean; passedTotp: boolean }): boolean {
  return input.staff && !input.passedTotp;
}

/** URL path of each step's page. */
export const STEP_PATH: Readonly<Record<SigninStep, string>> = {
  mfa: "/signin/code",
  setupMfa: "/signin/set-up-app",
  newPassword: "/signin/new-password",
};

/**
 * The `amr` written into the sealed session. MFA is recorded only when she
 * answered a TOTP code in this sign-in (SOFTWARE_TOKEN_MFA, or the first code
 * from the app she just set up): the admin gate reads it, so it never comes
 * from pool policy here.
 */
export function amrFor(passedTotp: boolean): string[] {
  return passedTotp ? ["PASSWORD", "SOFTWARE_TOKEN_MFA"] : ["PASSWORD"];
}

/** Only a same-site path, never `//host` or a full URL. */
export function safeNext(value: unknown, fallback = "/my-journey"): string {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
    ? value
    : fallback;
}

export function normaliseEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** A plain address: something@something.tld, no spaces, sane length. */
export function looksLikeEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Six digits, after removing the spaces an app shows between groups. */
export function cleanTotpCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.replace(/\s+/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

/**
 * The pool's password policy (infra/identity.tf): at least 12 characters,
 * with a lowercase letter, an uppercase letter and a number. Checked here so
 * she gets a clear message before Cognito is asked.
 */
export type PasswordProblem = "short" | "lower" | "upper" | "number";

export function passwordProblems(password: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < 12) problems.push("short");
  if (!/[a-z]/.test(password)) problems.push("lower");
  if (!/[A-Z]/.test(password)) problems.push("upper");
  if (!/[0-9]/.test(password)) problems.push("number");
  return problems;
}

/**
 * The otpauth link an authenticator app reads from the QR code.
 * https://github.com/google/google-authenticator/wiki/Key-Uri-Format
 */
export function otpauthUri(input: {
  issuer: string;
  account: string;
  secret: string;
}): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** The text key in groups of four, easier to type into an app. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}

/**
 * The browser's address from X-Forwarded-For. Caddy is the only proxy in
 * front of the app and appends the address it saw, so the last entry is the
 * one a client cannot forge.
 */
export function clientIpFrom(forwardedFor: string | null | undefined): string {
  const last = forwardedFor?.split(",").pop()?.trim();
  return last ? last : "unknown";
}

/**
 * Native sign-in is how members and staff sign in (Stage 5): on unless the
 * setting is exactly "false", which brings back Cognito's hosted page.
 */
export function nativeSigninOn(flag: string | undefined): boolean {
  return flag !== "false";
}

// ── Me: Extra security ────────────────────────────────────────────

/** What the Extra security row offers. Staff can never turn their app off. */
export type ExtraSecurity = "add" | "turnOff" | "required";

export function extraSecurityChoice(input: { appOn: boolean; staff: boolean }): ExtraSecurity {
  if (!input.appOn) return "add";
  return input.staff ? "required" : "turnOff";
}

/** The note under the row after she used it (`?security=` on Me). */
export const SECURITY_NOTICES = ["on", "off", "error", "signInAgain"] as const;
export type SecurityNotice = (typeof SECURITY_NOTICES)[number];

export function securityNotice(value: unknown): SecurityNotice | null {
  return typeof value === "string" && (SECURITY_NOTICES as readonly string[]).includes(value)
    ? (value as SecurityNotice)
    : null;
}

/** Me, with the note for the row. */
export const ME_PATH = "/my-journey/me";

export function mePathWith(notice: SecurityNotice): string {
  return `${ME_PATH}?security=${notice}`;
}
