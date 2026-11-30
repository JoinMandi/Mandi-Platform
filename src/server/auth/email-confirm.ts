import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/server/env";

/**
 * The link in her welcome email that confirms her address (TP36). The token
 * is her Cognito sub and an expiry, signed with a key derived from
 * SESSION_SECRET. It carries no email, no health data and nothing secret.
 */

export const CONFIRM_DAYS = 30;
const DAY_SECONDS = 24 * 60 * 60;
/** HMAC-SHA256 in base64url, unpadded. */
const SIGNATURE_LENGTH = 43;

function key(secret: string): Buffer {
  return createHmac("sha256", secret).update("mandi:email-confirm:v1").digest();
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", key(secret)).update(payload).digest("base64url");
}

export function emailConfirmToken(
  sub: string,
  now = Date.now(),
  secret = requireEnv("SESSION_SECRET"),
): string {
  const expires = Math.floor(now / 1000) + CONFIRM_DAYS * DAY_SECONDS;
  const payload = Buffer.from(`${sub}.${expires}`, "utf8").toString("base64url");
  // No separator: the email link allowlist takes [A-Za-z0-9_-] only.
  return `${payload}${sign(payload, secret)}`;
}

/** Her sub when the token is ours and in date, else null. */
export function readEmailConfirmToken(
  token: unknown,
  now = Date.now(),
  secret = requireEnv("SESSION_SECRET"),
): string | null {
  if (typeof token !== "string" || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const payload = token.slice(0, -SIGNATURE_LENGTH);
  const signature = token.slice(-SIGNATURE_LENGTH);
  if (!payload) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [sub, expires] = Buffer.from(payload, "base64url").toString("utf8").split(".");
  if (!sub || !/^[0-9a-f-]{36}$/i.test(sub)) return null;
  if (!/^\d+$/.test(expires ?? "") || Number(expires) < Math.floor(now / 1000)) return null;
  return sub;
}
