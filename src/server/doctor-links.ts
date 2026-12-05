/**
 * Her doctor's private link (TP48): /d/[token]. Server only.
 *
 * One link per woman per doctor. The token is 64 hex characters, derived
 * with HMAC from SESSION_SECRET and the link row's id, so every email to
 * that doctor about her can carry the same link; only its SHA-256 is stored.
 * Hex keeps it plain in a URL and the email link check.
 *
 * There is no expiry. The link works while she is matched to that doctor,
 * her latest C3 is a grant and she has not cancelled; the database checks
 * this on every read (care.doctor_link_live(), migration 0019). Doctors are
 * not users and never see admin.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { AttemptPolicy } from "@/lib/domain/attempt-limit";
import { ensureDoctorLinkRow } from "@/server/data/doctor-links";
import type { Db } from "@/server/db/pool";
import { requireEnv } from "@/server/env";
import { createIpLimiter } from "@/server/ip-limit";

const TOKEN = /^[0-9a-f]{64}$/;

export function isDoctorToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN.test(value);
}

/** The token for a link row. */
export function doctorLinkToken(linkId: string, secret = requireEnv("SESSION_SECRET")): string {
  const key = createHmac("sha256", secret).update("mandi:doctor-link:v1").digest();
  return createHmac("sha256", key).update(linkId).digest("hex");
}

/** What the database stores and matches: the token's SHA-256, in hex. */
export function doctorTokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Her link for this doctor, created the first time; returns the token (service client). */
export async function ensureDoctorLink(
  db: Db,
  her: { userId: string; visitorId: string; doctorId: string },
  secret?: string,
): Promise<string> {
  const id = randomUUID();
  const token = doctorLinkToken(id, secret);
  const row = await ensureDoctorLinkRow(db, {
    id,
    user_id: her.userId,
    visitor_id: her.visitorId,
    doctor_id: her.doctorId,
    token_hash: doctorTokenHash(token),
  });
  return row.id === id ? token : doctorLinkToken(row.id, secret);
}

export function doctorSummaryUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/d/${token}`;
}

/** /d/ pages and the outcome form, per IP address: 60 requests in 15 minutes. */
export const DOCTOR_LINK_POLICY: AttemptPolicy = { max: 60, windowMs: 15 * 60_000 };
export const doctorLinkLimiter = createIpLimiter(DOCTOR_LINK_POLICY);
