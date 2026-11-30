import { STEP_PATH, amrFor, outcomeFor } from "@/lib/domain/signin";
import { verifyIdTokenSignature } from "@/server/auth/cognito";
import { associateTotp, type CognitoStep } from "@/server/auth/cognito-native";
import {
  clearPendingSignin,
  savePendingSignin,
  type PendingSignin,
} from "@/server/auth/signin-state";
import { startUserSession } from "@/server/auth/user-session";

/**
 * Native sign-in's shared step (Stage 5a, shared with Stage 5's account
 * creation): what to do with Cognito's answer. Server only.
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
  /** Forgot password: that isn't an email address. */
  | "email"
  /** Forgot password: the reset link is old, changed or already used. */
  | "link"
  | "unavailable";

/**
 * Follows Cognito's answer: sets up the next page, or finishes the sign-in.
 * Returns the path to go to, or an error. `passedTotp` is true only when this
 * answer came back from a TOTP code she just entered.
 */
export async function advanceSignin(
  step: CognitoStep,
  context: {
    email: string;
    username: string;
    next: string;
    passedTotp: boolean;
  },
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
    console.warn(
      `[signin] unsupported challenge: ${step.challengeName ?? "none"}`,
    );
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
