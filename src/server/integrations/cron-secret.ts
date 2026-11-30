/**
 * The shared secret the scheduler's Lambda sends to /api/cron/[job]. Server only.
 *
 * Staging reads it from its own Secrets Manager secret (infra/jobs.tf), not the
 * app secret: the Lambda can then read the cron secret and nothing else, and
 * no new variable has to reach the instance's .env (which would mean
 * replacing the instance). Local runs and tests can set CRON_SECRET instead.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

const DEFAULT_SECRET_ID = "mandi/staging/cron";
const CACHE_MS = 5 * 60_000;

let cached: { value: string; at: number } | undefined;
let client: SecretsManagerClient | undefined;

export async function getCronSecret(): Promise<string> {
  const local = process.env.CRON_SECRET;
  if (local) return local;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  client ??= new SecretsManagerClient({ region: process.env.AWS_REGION ?? "af-south-1" });
  const out = await client.send(
    new GetSecretValueCommand({ SecretId: process.env.CRON_SECRET_ID ?? DEFAULT_SECRET_ID }),
  );
  const value = out.SecretString ?? "";
  if (value.length < 32) throw new Error("cron secret missing or too short");
  cached = { value, at: Date.now() };
  return value;
}

/** Constant-time check of an `Authorization: Bearer <secret>` header. */
export function bearerMatches(header: string | null, secret: string): boolean {
  if (!header?.startsWith("Bearer ") || !secret) return false;
  const given = createHash("sha256").update(header.slice(7)).digest();
  const want = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, want);
}
