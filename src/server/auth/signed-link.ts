import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/server/env";

/**
 * Signed links in Mandi's own emails (confirm my email, reset my password).
 * The token is a few plain fields and an expiry, signed with a key derived
 * from SESSION_SECRET and the link's purpose, so one kind of link can never
 * be used as another. Only [A-Za-z0-9_-]: the email link allowlist takes
 * nothing else. It carries no email address and no health data.
 */

/** HMAC-SHA256 in base64url, unpadded. */
const SIGNATURE_LENGTH = 43;
const FIELD = /^[A-Za-z0-9-]{1,64}$/;

export type LinkPurpose = "email-confirm" | "password-reset";

function key(purpose: LinkPurpose, secret: string): Buffer {
  return createHmac("sha256", secret).update(`mandi:${purpose}:v1`).digest();
}

function sign(purpose: LinkPurpose, payload: string, secret: string): string {
  return createHmac("sha256", key(purpose, secret)).update(payload).digest("base64url");
}

export function signLink(
  purpose: LinkPurpose,
  fields: string[],
  ttlSeconds: number,
  now = Date.now(),
  secret = requireEnv("SESSION_SECRET"),
): string {
  if (fields.length === 0 || !fields.every((f) => FIELD.test(f))) throw new Error("signed link fields must be plain ids");
  const expires = Math.floor(now / 1000) + ttlSeconds;
  const payload = Buffer.from([...fields, String(expires)].join("."), "utf8").toString("base64url");
  return `${payload}${sign(purpose, payload, secret)}`;
}

/** The fields when the token is ours, for this purpose and in date; else null. */
export function readLink(
  purpose: LinkPurpose,
  token: unknown,
  fieldCount: number,
  now = Date.now(),
  secret = requireEnv("SESSION_SECRET"),
): string[] | null {
  if (typeof token !== "string" || token.length > 300 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const payload = token.slice(0, -SIGNATURE_LENGTH);
  const signature = token.slice(-SIGNATURE_LENGTH);
  if (!payload) return null;
  const expected = Buffer.from(sign(purpose, payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const parts = Buffer.from(payload, "base64url").toString("utf8").split(".");
  if (parts.length !== fieldCount + 1) return null;
  const expires = parts.pop()!;
  if (!/^\d+$/.test(expires) || Number(expires) < Math.floor(now / 1000)) return null;
  return parts.every((f) => FIELD.test(f)) ? parts : null;
}
