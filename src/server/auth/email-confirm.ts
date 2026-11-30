import { readLink, signLink } from "@/server/auth/signed-link";

/**
 * The link in her welcome email that confirms her address (TP36): her
 * Cognito sub and an expiry, signed (see signed-link.ts).
 */

export const CONFIRM_DAYS = 30;
const UUID = /^[0-9a-f-]{36}$/i;

export function emailConfirmToken(sub: string, now = Date.now(), secret?: string): string {
  return signLink("email-confirm", [sub], CONFIRM_DAYS * 24 * 60 * 60, now, secret);
}

/** Her sub when the token is ours and in date, else null. */
export function readEmailConfirmToken(token: unknown, now = Date.now(), secret?: string): string | null {
  const fields = readLink("email-confirm", token, 1, now, secret);
  return fields && UUID.test(fields[0]) ? fields[0] : null;
}
