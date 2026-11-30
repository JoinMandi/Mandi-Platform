"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  cleanTotpCode,
  clientIpFrom,
  looksLikeEmail,
  nativeSigninOn,
  normaliseEmail,
  passwordProblems,
  safeNext,
} from "@/lib/domain/signin";
import { attemptsBlocked, noteAttempt, noteFailure } from "@/server/auth/attempts";
import {
  answerNewPassword,
  answerTotp,
  cognitoErrorName,
  resetPasswordWithCode,
  sendPasswordResetCode,
  startPasswordSignIn,
  verifyTotpAndFinish,
} from "@/server/auth/cognito-native";
import { advanceSignin, type SigninError } from "@/server/auth/signin-flow";
import { clearPendingSignin, readPendingSignin, type PendingSignin } from "@/server/auth/signin-state";

/**
 * Native sign-in (Stage 5a), behind NATIVE_SIGNIN_ENABLED. Each action takes
 * the form, talks to Cognito, and either returns an error code for the page
 * or redirects to the next page. Error codes never carry what she typed, and
 * nothing she typed is logged: only Cognito's error name is.
 */

export type { SigninError };

export interface SigninFormState {
  error?: SigninError;
  /** Forgot password: the code has been asked for (never says whether the account exists). */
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

  if (attemptsBlocked({ email, ip })) return { error: "tooMany" };
  noteAttempt(ip);

  if (!looksLikeEmail(email) || typeof password !== "string" || password.length === 0) {
    noteFailure(email);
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
      noteFailure(email);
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
  if (attemptsBlocked({ email: pending.email, ip })) return { error: "tooMany" };
  noteAttempt(ip);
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
    if (wrongResult === "code") noteFailure(pending.email);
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

/** MFA_SETUP: the first code from the app she just added. */
export async function finishAppSetup(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  const loaded = await pendingFor("setupMfa");
  if ("error" in loaded) return loaded;
  const { pending } = loaded;

  const code = cleanTotpCode(form.get("code"));
  if (!code) return { error: "code" };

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
 * Forgot password, part 1. Always answers "sent", whether or not there is an
 * account for that email, so the page never tells anyone who is a member.
 */
export async function requestPasswordReset(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  if (!enabled()) return { error: "unavailable" };
  const email = normaliseEmail(form.get("email"));
  const ip = ipAddress();
  if (attemptsBlocked({ email, ip })) return { error: "tooMany" };
  noteAttempt(ip);
  if (!looksLikeEmail(email)) return { error: "email" };

  try {
    await sendPasswordResetCode(email);
  } catch (error) {
    logFailure("reset code", error);
    const name = cognitoErrorName(error);
    if (THROTTLED.has(name)) return { error: "tooMany" };
    // No account, or an address not yet confirmed: the same answer as success.
    if (!NO_RESET.has(name)) return { error: "unavailable" };
  }
  return { sent: true };
}

const NO_RESET = new Set(["UserNotFoundException", "InvalidParameterException", "NotAuthorizedException"]);

/** Forgot password, part 2: the emailed code and her new password. */
export async function resetPassword(
  _previous: SigninFormState,
  form: FormData,
): Promise<SigninFormState> {
  if (!enabled()) return { error: "unavailable", sent: true };
  const email = normaliseEmail(form.get("email"));
  const ip = ipAddress();
  if (attemptsBlocked({ email, ip })) return { error: "tooMany", sent: true };
  noteAttempt(ip);

  const code = cleanTotpCode(form.get("code"));
  const password = form.get("password");
  const confirm = form.get("confirm");
  if (!looksLikeEmail(email) || !code) return { error: "code", sent: true };
  if (typeof password !== "string" || typeof confirm !== "string") return { error: "weakPassword", sent: true };
  if (password !== confirm) return { error: "passwordMismatch", sent: true };
  if (passwordProblems(password).length > 0) return { error: "weakPassword", sent: true };

  try {
    await resetPasswordWithCode(email, code, password);
  } catch (error) {
    logFailure("reset", error);
    const name = cognitoErrorName(error);
    if (THROTTLED.has(name)) return { error: "tooMany", sent: true };
    if (name === "InvalidPasswordException") return { error: "weakPassword", sent: true };
    if (["CodeMismatchException", "ExpiredCodeException", "UserNotFoundException"].includes(name)) {
      noteFailure(email);
      return { error: "code", sent: true };
    }
    return { error: "unavailable", sent: true };
  }
  redirect("/signin?reset=1");
}

