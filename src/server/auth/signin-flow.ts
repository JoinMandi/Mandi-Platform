import type { JWTPayload } from "jose";
import { STEP_PATH, amrFor, isStaffRole, mustSetUpApp, outcomeFor } from "@/lib/domain/signin";
import { groupsFromClaims, roleFromGroups, verifyIdTokenSignature } from "@/server/auth/cognito";
import { associateTotp, associateTotpForAccount, type CognitoStep } from "@/server/auth/cognito-native";
import {
  clearPendingSignin,
  savePendingSignin,
  type PendingSignin,
} from "@/server/auth/signin-state";
import { startUserSession } from "@/server/auth/user-session";
import { getUserAccount } from "@/server/data/users";
import { withUser } from "@/server/db/withUser";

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
 * Staff if either web.users (the source of truth for roles) or the token's
 * Cognito groups say so: whichever is set first, she is held to the staff
 * rule. A failed lookup throws, so the sign-in stops rather than passing.
 */
async function isStaff(sub: string, claims: JWTPayload): Promise<boolean> {
  if (isStaffRole(roleFromGroups(groupsFromClaims(claims)))) return true;
  const account = await withUser({ id: sub, role: "" }, (db) => getUserAccount(db, sub));
  return isStaffRole(account?.role);
}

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
    const sub = String(claims.sub);
    const email = typeof claims.email === "string" ? claims.email : context.email;
    const expiresAt = Math.floor(Date.now() / 1000) + step.tokens.expiresIn;

    // Staff whom Cognito let in without a code: no session until their app is set up.
    if (mustSetUpApp({ staff: await isStaff(sub, claims), passedTotp: context.passedTotp })) {
      if (!step.tokens.accessToken) {
        console.warn("[signin] staff sign-in without an access token");
        await clearPendingSignin();
        return { error: "unavailable" };
      }
      await savePendingSignin({
        step: "setupMfa",
        cognitoSession: "",
        username: step.username ?? context.username,
        email,
        next: context.next,
        totpSecret: await associateTotpForAccount(step.tokens.accessToken),
        account: { sub, accessToken: step.tokens.accessToken, expiresAt, chosen: false },
      });
      return { path: STEP_PATH.setupMfa };
    }

    await startUserSession({
      sub,
      email,
      amr: amrFor(context.passedTotp),
      accessToken: step.tokens.accessToken,
      expiresAt,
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
