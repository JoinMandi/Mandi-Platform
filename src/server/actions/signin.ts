"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  amrFor,
  cleanTotpCode,
  clientIpFrom,
  looksLikeEmail,
  nativeSigninOn,
  normaliseEmail,
  passwordProblems,
  safeNext,
} from "@/lib/domain/signin";
import { passwordResetLimit, signinLimit } from "@/server/auth/attempts";
import {
  answerNewPassword,
  answerTotp,
  cognitoErrorName,
  confirmMemberEmail,
  setMemberPassword,
  startPasswordSignIn,
  verifyTotpAndFinish,
  verifyTotpForAccount,
} from "@/server/auth/cognito-native";
import { passwordResetToken, readPasswordResetToken } from "@/server/auth/password-reset-link";
import { advanceSignin, type SigninError } from "@/server/auth/signin-flow";
import { clearPendingSignin, readPendingSignin, type PendingSignin } from "@/server/auth/signin-state";
import { startUserSession } from "@/server/auth/user-session";
import { markResetLinkUsed } from "@/server/data/password-resets";
import { findUserByEmail } from "@/server/data/users";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";

/**
 * Native sign-in (Stage 5a), behind NATIVE_SIGNIN_ENABLED. Each action takes
 * the form, talks to Cognito, and either returns an error code for the page
 * or redirects to the next page. Error codes never carry what she typed, and
 * nothing she typed is logged: only Cognito's error name is.
 */

export type { SigninError };

export interface SigninFormState {
  error?: SigninError;
  /** Forgot password: the link has been asked for (never says whether the account exists). */
  sent?: boolean;
}

const WRONG_CREDENTIALS = new Set([
  "NotAuthorizedException",
  "UserNotFoundException",
  "UserNotConfirmedException",
  "PasswordResetRequiredException",
  "InvalidParameterException",
]);
const WRONG_CODE = new Set([
  "CodeMismatchException",
  "EnableSoftwareTokenMFAException",
  "InvalidParameterException",
]);
const SESSION_OVER = new Set(["NotAuthorizedException", "ExpiredCodeException"]);
const THROTTLED = new Set(["TooManyRequestsException", "LimitExceededException"]);

function enabled(): boolean {
  return nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED);
}

function ipAddress(): string {
  return clientIpFrom(headers().get("x-forwarded-for"));
}

function logFailure(stage: string, error: unknown) {
  console.warn(`[signin] ${stage} failed: ${cognitoErrorName(error)}`);
}

export async function signInWithPassword(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  if (!enabled()) return { error: "unavailable" };

  const email = normaliseEmail(form.get("email"));
  const password = form.get("password");
  const next = safeNext(form.get("next"));
  const ip = ipAddress();

  if (signinLimit.blocked({ email, ip })) return { error: "tooMany" };
  signinLimit.noteAttempt(ip);

  if (!looksLikeEmail(email) || typeof password !== "string" || password.length === 0) {
    signinLimit.noteFailure(email);
    return { error: "invalid" };
  }

  let result: { path: string } | { error: SigninError };
  try {
    await clearPendingSignin();
    const step = await startPasswordSignIn(email, password);
    result = await advanceSignin(step, { email, username: email, next, passedTotp: false });
  } catch (error) {
    logFailure("password", error);
    const name = cognitoErrorName(error);
    if (WRONG_CREDENTIALS.has(name)) {
      signinLimit.noteFailure(email);
      return { error: "invalid" };
    }
    return { error: THROTTLED.has(name) ? "tooMany" : "unavailable" };
  }
  if ("error" in result) return result;
  redirect(result.path);
}

/** Shared by the three challenge pages: load the pending sign-in and check limits. */
async function pendingFor(
  step: PendingSignin["step"],
): Promise<{ pending: PendingSignin } | { error: SigninError }> {
  if (!enabled()) return { error: "unavailable" };
  const pending = await readPendingSignin();
  if (!pending || pending.step !== step) return { error: "expired" };
  const ip = ipAddress();
  if (signinLimit.blocked({ email: pending.email, ip })) return { error: "tooMany" };
  signinLimit.noteAttempt(ip);
  return { pending };
}

async function challengeFailed(
  stage: string,
  error: unknown,
  pending: PendingSignin,
  wrong: Set<string>,
  wrongResult: SigninError,
): Promise<SigninFormState> {
  logFailure(stage, error);
  const name = cognitoErrorName(error);
  if (wrong.has(name)) {
    // A wrong code counts against her email; a password the policy refuses does not.
    if (wrongResult === "code") signinLimit.noteFailure(pending.email);
    return { error: wrongResult };
  }
  if (SESSION_OVER.has(name)) {
    await clearPendingSignin();
    return { error: "expired" };
  }
  return { error: THROTTLED.has(name) ? "tooMany" : "unavailable" };
}

/** SOFTWARE_TOKEN_MFA: the 6-digit code from her app. */
export async function submitSigninCode(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  const loaded = await pendingFor("mfa");
  if ("error" in loaded) return loaded;
  const { pending } = loaded;

  const code = cleanTotpCode(form.get("code"));
  if (!code) return { error: "code" };

  let result: { path: string } | { error: SigninError };
  try {
    const step = await answerTotp(pending.cognitoSession, pending.username, code);
    result = await advanceSignin(step, { ...pending, passedTotp: true });
  } catch (error) {
    return challengeFailed("code", error, pending, WRONG_CODE, "code");
  }
  if ("error" in result) return result;
  redirect(result.path);
}

/**
 * The first code from the app she just added. Either Cognito's MFA_SETUP
 * challenge, or (pool MFA is OPTIONAL) setup with her access token: staff
 * Cognito signed in without a code, or a member who chose it in Me. Only a
 * code that checks out turns the app on and writes her session.
 */
export async function finishAppSetup(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  const loaded = await pendingFor("setupMfa");
  if ("error" in loaded) return loaded;
  const { pending } = loaded;

  const code = cleanTotpCode(form.get("code"));
  if (!code) return { error: "code" };

  const account = pending.account;
  if (account) {
    try {
      await verifyTotpForAccount(account.accessToken, code);
      await startUserSession({
        sub: account.sub,
        email: pending.email || null,
        amr: amrFor(true),
        accessToken: account.accessToken,
        expiresAt: account.expiresAt,
      });
      await clearPendingSignin();
    } catch (error) {
      return challengeFailed("app setup", error, pending, WRONG_CODE, "code");
    }
    redirect(pending.next);
  }

  let result: { path: string } | { error: SigninError };
  try {
    const step = await verifyTotpAndFinish(pending.cognitoSession, pending.username, code);
    result = await advanceSignin(step, { ...pending, passedTotp: true });
  } catch (error) {
    return challengeFailed("app setup", error, pending, WRONG_CODE, "code");
  }
  if ("error" in result) return result;
  redirect(result.path);
}

/** NEW_PASSWORD_REQUIRED: invited staff choose their own password. */
export async function chooseNewPassword(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  const loaded = await pendingFor("newPassword");
  if ("error" in loaded) return loaded;
  const { pending } = loaded;

  const password = form.get("password");
  const confirm = form.get("confirm");
  if (typeof password !== "string" || typeof confirm !== "string") {
    return { error: "weakPassword" };
  }
  if (password !== confirm) return { error: "passwordMismatch" };
  if (passwordProblems(password).length > 0) return { error: "weakPassword" };

  let result: { path: string } | { error: SigninError };
  try {
    const step = await answerNewPassword(pending.cognitoSession, pending.username, password);
    result = await advanceSignin(step, { ...pending, passedTotp: false });
  } catch (error) {
    return challengeFailed(
      "new password",
      error,
      pending,
      new Set(["InvalidPasswordException", "InvalidParameterException"]),
      "weakPassword",
    );
  }
  if ("error" in result) return result;
  redirect(result.path);
}

/**
 * Forgot password, part 1: Mandi's own reset link, through the outbox in her
 * language. Always answers "sent", whether or not there is an account, so the
 * page never tells anyone who is a member. Works whether or not she has
 * confirmed her email. At most a few links per address per 15 minutes.
 */
export async function requestPasswordReset(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  if (!enabled()) return { error: "unavailable" };
  const email = normaliseEmail(form.get("email"));
  const ip = ipAddress();
  if (passwordResetLimit.blocked({ email, ip })) return { error: "tooMany" };
  passwordResetLimit.noteAttempt(ip);
  if (!looksLikeEmail(email)) return { error: "email" };
  // Each request counts against the address, so nobody can flood her inbox.
  passwordResetLimit.noteFailure(email);

  try {
    const key = await withService(async (db) => {
      const user = await findUserByEmail(db, email);
      if (!user) return null;
      const { token, nonce } = passwordResetToken(user.id);
      const key = `password-reset:${nonce}`;
      await queueEmail(db, {
        key,
        template: "password-reset",
        lang: user.language_code,
        to: user.email,
        params: { resetUrl: `${emailContext().origin}/signin/reset?token=${token}` },
      });
      return key;
    });
    // Send now; if that fails the row stays pending for the sweep.
    if (key) await dispatchEmails({ key }).catch(() => undefined);
  } catch (error) {
    logFailure("reset link", error);
    return { error: "unavailable" };
  }
  return { sent: true };
}

/**
 * Forgot password, part 2, on /signin/reset: the signed link and her new
 * password. The link works once: its use is recorded in the same transaction
 * that sets the password, so a failed save leaves it usable.
 */
export async function resetPassword(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  if (!enabled()) return { error: "unavailable" };
  const link = readPasswordResetToken(form.get("token"));
  if (!link) return { error: "link" };
  const ip = ipAddress();
  if (passwordResetLimit.blocked({ email: link.sub, ip })) return { error: "tooMany" };
  passwordResetLimit.noteAttempt(ip);

  const password = form.get("password");
  const confirm = form.get("confirm");
  if (typeof password !== "string" || typeof confirm !== "string") return { error: "weakPassword" };
  if (password !== confirm) return { error: "passwordMismatch" };
  if (passwordProblems(password).length > 0) return { error: "weakPassword" };

  try {
    const fresh = await withService(async (db) => {
      if (!(await markResetLinkUsed(db, link.nonce, link.sub))) return false;
      await setMemberPassword(link.sub, password);
      return true;
    });
    if (!fresh) return { error: "link" };
  } catch (error) {
    logFailure("reset", error);
    const name = cognitoErrorName(error);
    if (THROTTLED.has(name)) return { error: "tooMany" };
    if (name === "InvalidPasswordException") return { error: "weakPassword" };
    // Her account is gone (in Cognito, or the row's foreign key refused it): the link is no good.
    if (name === "UserNotFoundException" || (error as { code?: string }).code === "23503") return { error: "link" };
    return { error: "unavailable" };
  }
  // She opened the link from her inbox, so her address is hers.
  await confirmMemberEmail(link.sub).catch((error) => logFailure("reset confirm", error));
  redirect("/signin?reset=1");
}

