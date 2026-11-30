/**
 * Paystack, test mode only (Stage 3a). Server only.
 *
 * Staging reads the secret key and plan code from their own Secrets Manager
 * secret, `mandi/staging/paystack` (infra/payments.tf), as JSON:
 *   {"secret_key": "sk_test_…", "plan_code": "PLN_…"}
 * The value is put there by hand, so the key never sits in Terraform state.
 * Local runs and tests can set PAYSTACK_SECRET_KEY and PAYSTACK_PLAN_CODE.
 */
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import {
  isPaystackCheckoutUrl,
  isPlanCode,
  isTestSecretKey,
  type InitializeBody,
} from "@/lib/domain/payment";

const DEFAULT_SECRET_ID = "mandi/staging/paystack";
const API = "https://api.paystack.co";
const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 10_000;

export type PaystackConfig = { secretKey: string; planCode: string };

/** Carries a short code only: never Paystack's message, never the key. */
export class PaystackError extends Error {
  constructor(readonly code: string) {
    super(`paystack: ${code}`);
    this.name = "PaystackError";
  }
}

let cached: { value: PaystackConfig; at: number } | undefined;
let client: SecretsManagerClient | undefined;

function checked(secretKey: unknown, planCode: unknown): PaystackConfig {
  if (!isTestSecretKey(secretKey)) throw new PaystackError("not_test_key");
  if (!isPlanCode(planCode)) throw new PaystackError("bad_plan_code");
  return { secretKey, planCode };
}

export async function getPaystackConfig(): Promise<PaystackConfig> {
  const localKey = process.env.PAYSTACK_SECRET_KEY;
  if (localKey) return checked(localKey, process.env.PAYSTACK_PLAN_CODE);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  client ??= new SecretsManagerClient({ region: process.env.AWS_REGION ?? "af-south-1" });
  const out = await client.send(
    new GetSecretValueCommand({ SecretId: process.env.PAYSTACK_SECRET_ID ?? DEFAULT_SECRET_ID }),
  );
  let parsed: { secret_key?: unknown; plan_code?: unknown };
  try {
    parsed = JSON.parse(out.SecretString ?? "");
  } catch {
    throw new PaystackError("secret_not_json");
  }
  const value = checked(parsed?.secret_key, parsed?.plan_code);
  cached = { value, at: Date.now() };
  return value;
}

/** Test hook: forget the cached secret. */
export function resetPaystackCache(): void {
  cached = undefined;
}

/**
 * POST /transaction/initialize. Returns Paystack's hosted checkout URL; a
 * successful card payment there starts the subscription to `body.plan`.
 */
export async function initializeTransaction(
  config: PaystackConfig,
  body: InitializeBody,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let res: Response;
  try {
    res = await fetchImpl(`${API}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new PaystackError("network");
  }
  if (!res.ok) throw new PaystackError(`http_${res.status}`);

  const json = (await res.json().catch(() => null)) as {
    status?: unknown;
    data?: { authorization_url?: unknown };
  } | null;
  const url = json?.data?.authorization_url;
  if (json?.status !== true || !isPaystackCheckoutUrl(url)) throw new PaystackError("bad_response");
  return url;
}
