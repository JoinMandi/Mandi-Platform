import { randomBytes } from "node:crypto";
import { readLink, signLink } from "@/server/auth/signed-link";

/**
 * Forgot password (Stage 5): Mandi's own reset link, sent through the outbox.
 * Signed, one hour, and single use: its nonce is written to
 * web.password_reset_uses when she saves her new password.
 */

export const RESET_MINUTES = 60;
const UUID = /^[0-9a-f-]{36}$/i;

export function passwordResetToken(sub: string, now = Date.now(), secret?: string): { token: string; nonce: string } {
  const nonce = randomBytes(18).toString("base64url").replace(/_/g, "A");
  return { token: signLink("password-reset", [sub, nonce], RESET_MINUTES * 60, now, secret), nonce };
}

/** Her sub and the link's nonce when the token is ours and in date, else null. */
export function readPasswordResetToken(
  token: unknown,
  now = Date.now(),
  secret?: string,
): { sub: string; nonce: string } | null {
  const fields = readLink("password-reset", token, 2, now, secret);
  if (!fields || !UUID.test(fields[0])) return null;
  return { sub: fields[0], nonce: fields[1] };
}
