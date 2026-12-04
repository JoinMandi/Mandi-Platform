import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import type { SigninStep } from "@/lib/domain/signin";
import { isProduction, requireEnv } from "@/server/env";

/**
 * A sign-in that is part way through Cognito's challenges, sealed in its own
 * short-lived cookie (`mandi_signin`), never in `mandi_session`: the
 * middleware treats `mandi_session` as "signed in", and a half-finished
 * sign-in is not.
 *
 * It holds Cognito's opaque session and, during MFA setup, the TOTP secret so
 * the page can draw the QR code (and, for setup without a challenge, the
 * access token). Never a password or a code. Sealed and
 * httpOnly, so the browser cannot read it.
 */
export interface PendingSignin {
  step: SigninStep;
  /** Cognito's session for the next call (valid for the client's auth_session_validity). */
  cognitoSession: string;
  /** Cognito's username for challenge answers (USER_ID_FOR_SRP, else the email). */
  username: string;
  email: string;
  next: string;
  /** MFA setup only: the secret from AssociateSoftwareToken. */
  totpSecret?: string;
  /**
   * MFA setup without a Cognito challenge (pool MFA is OPTIONAL): staff whom
   * Cognito signed in without a code, or a member adding an app from Me. Who
   * Cognito already knows her to be, and the access token that sets up the
   * app. No session is written until her first code checks out.
   * `cognitoSession` is empty then.
   */
  account?: {
    sub: string;
    accessToken: string;
    /** Unix seconds: when the session she gets afterwards ends. */
    expiresAt: number;
    /** True when she chose this herself (Me); false when staff must. */
    chosen: boolean;
  };
}

interface SigninCookie {
  pending?: PendingSignin;
}

/** Matches the app client's auth_session_validity (infra/identity.tf). */
const PENDING_TTL_SECONDS = 10 * 60;

function options(): SessionOptions {
  return {
    cookieName: "mandi_signin",
    password: requireEnv("SESSION_SECRET"),
    ttl: PENDING_TTL_SECONDS,
    cookieOptions: {
      httpOnly: true,
      secure: isProduction(),
      // Strict: only our own pages post the next step.
      sameSite: "strict",
      path: "/signin",
    },
  };
}

async function cookie() {
  return getIronSession<SigninCookie>(await cookies(), options());
}

export async function readPendingSignin(): Promise<PendingSignin | null> {
  return (await cookie()).pending ?? null;
}

export async function savePendingSignin(pending: PendingSignin): Promise<void> {
  const store = await cookie();
  store.pending = pending;
  await store.save();
}

export async function clearPendingSignin(): Promise<void> {
  (await cookie()).destroy();
}
