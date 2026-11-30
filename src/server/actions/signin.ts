"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  STEP_PATH,
  amrFor,
  cleanTotpCode,
  clientIpFrom,
  looksLikeEmail,
  nativeSigninOn,
  normaliseEmail,
  outcomeFor,
  passwordProblems,
  safeNext,
} from "@/lib/domain/signin";
import { attemptsBlocked, noteAttempt, noteFailure } from "@/server/auth/attempts";
import { verifyIdTokenSignature } from "@/server/auth/cognito";
import {
  answerNewPassword,
  answerTotp,
  associateTotp,
  cognitoErrorName,
  startPasswordSignIn,
  verifyTotpAndFinish,
  type CognitoStep,
} from "@/server/auth/cognito-native";
import {
  clearPendingSignin,
  readPendingSignin,
  savePendingSignin,
  type PendingSignin,
} from "@/server/auth/signin-state";
import { startUserSession } from "@/server/auth/user-session";

/**
 * Native sign-in (Stage 5a), behind NATIVE_SIGNIN_ENABLED. Each action takes
 * the form, talks to Cognito, and either returns an error code for the page
 * or redirects to the next page. Error codes never carry what she typed, and
 * nothing she typed is logged: only Cognito's error name is.
 */

export type SigninError =
  /** Wrong email or password, or no such account: always the same message. */
  | "invalid"
  | "tooMany"
  /** Wrong or malformed 6-digit code. */
  | "code"
  /** Cognito's session ran out: start again. */
  | "expired"
  /** New password doesn't meet the policy. */
  | "weakPassword"
  | "passwordMismatch"
  | "unavailable";

export interface SigninFormState {
  error?: SigninError;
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

/**
 * Follows Cognito's answer: sets up the next page, or finishes the sign-in.
 * Returns the path to go to, or an error. `passedTotp` is true only when this
 * answer came back from a TOTP code she just entered.
 */
async function advance(
  step: CognitoStep,
  context: { email: string; username: string; next: string; passedTotp: boolean },
): Promise<{ path: string } | { error: SigninError }> {
  const outcome = outcomeFor({
    challengeName: step.challengeName,
    hasTokens: !!step.tokens,
  });

  if (outcome.kind === "done" && step.tokens) {
    const claims = await verifyIdTokenSignature(step.tokens.idToken);
    await startUserSession({
      sub: String(claims.sub),
      email: typeof claims.email === "string" ? claims.email : context.email,
      amr: amrFor(context.passedTotp),
    });
    await clearPendingSignin();
    return { path: context.next };
  }

  if (outcome.kind !== "step" || !step.session) {
    console.warn(`[signin] unsupported challenge: ${step.challengeName ?? "none"}`);
    await clearPendingSignin();
    return { error: "unavailable" };
  }

  const pending: PendingSignin = {
    step: outcome.step,
    cognitoSession: step.session,
    username: step.username ?? context.username,
    email: context.email,
    next: context.next,
  };
  if (outcome.step === "setupMfa") {
    const totp = await associateTotp(step.session);
    pending.cognitoSession = totp.session;
    pending.totpSecret = totp.secret;
  }
  await savePendingSignin(pending);
  return { path: STEP_PATH[outcome.step] };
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
    result = await advance(step, { email, username: email, next, passedTotp: false });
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
    result = await advance(step, { ...pending, passedTotp: true });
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
    result = await advance(step, { ...pending, passedTotp: true });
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
    result = await advance(step, { ...pending, passedTotp: false });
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
