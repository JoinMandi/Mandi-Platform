"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ME_PATH, STEP_PATH, isStaffRole, mePathWith } from "@/lib/domain/signin";
import { getSessionUser } from "@/server/auth";
import {
  appCodeOn,
  associateTotpForAccount,
  cognitoErrorName,
  turnOffAppCode,
} from "@/server/auth/cognito-native";
import { getSession } from "@/server/auth/session";
import { savePendingSignin } from "@/server/auth/signin-state";

/**
 * Me, Extra security. The pool's MFA is OPTIONAL: a member chooses whether
 * Cognito asks her for a code from an app at sign-in. Adding one reuses the
 * sign-in's /signin/set-up-app page; her session is rewritten with MFA only
 * once her first code checks out. Staff always have it and cannot turn it
 * off. Logs carry Cognito's error name only.
 */

const SIGN_IN = `/auth/login?next=${encodeURIComponent(ME_PATH)}`;

/** "Add a sign-in code from an app": make the secret, then the QR page. */
export async function addSigninApp(): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect(SIGN_IN);
  const sealed = (await getSession()).user;
  // A session from before access tokens were kept: a fresh sign-in has one.
  if (!sealed?.accessToken) redirect(mePathWith("signInAgain"));

  let path: string;
  try {
    if (await appCodeOn(user.id)) {
      path = ME_PATH;
    } else {
      const secret = await associateTotpForAccount(sealed.accessToken);
      await savePendingSignin({
        step: "setupMfa",
        cognitoSession: "",
        username: user.id,
        email: user.email ?? "",
        next: mePathWith("on"),
        totpSecret: secret,
        account: { sub: user.id, accessToken: sealed.accessToken, expiresAt: sealed.expiresAt, chosen: true },
      });
      path = STEP_PATH.setupMfa;
    }
  } catch (error) {
    const name = cognitoErrorName(error);
    console.warn(`[security] adding an app failed: ${name}`);
    // Her access token was revoked or ran out.
    path = name === "NotAuthorizedException" ? mePathWith("signInAgain") : mePathWith("error");
  }
  redirect(path);
}

/**
 * "Turn off": members only, and only from a session that passed a code, so
 * a stolen password alone can never take the code away. Done with her own
 * access token, so the app role needs no admin MFA permission.
 */
export async function turnOffSigninApp(): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect(SIGN_IN);
  if (isStaffRole(user.role)) redirect(ME_PATH);
  if (!user.mfa) redirect(mePathWith("signInAgain"));
  const sealed = (await getSession()).user;
  // A session from before access tokens were kept: a fresh sign-in has one.
  if (!sealed?.accessToken) redirect(mePathWith("signInAgain"));

  let path = mePathWith("off");
  try {
    await turnOffAppCode(sealed.accessToken);
  } catch (error) {
    const name = cognitoErrorName(error);
    console.warn(`[security] turning the app off failed: ${name}`);
    // Her access token was revoked or ran out.
    path = name === "NotAuthorizedException" ? mePathWith("signInAgain") : mePathWith("error");
  }
  revalidatePath(ME_PATH);
  redirect(path);
}
