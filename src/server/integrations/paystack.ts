/**
 * The Paystack adapter for the payment port. Test mode only. Plain fetch, no SDK.
 * Server only.
 *
 * Staging reads the key and both plan codes from Secrets Manager,
 * `mandi/staging/paystack` (infra/payments.tf), as JSON:
 *   {"secret_key": "sk_test_…", "plan_codes": {"A": "PLN_…", "B": "PLN_…"}}
 * Plan A is R99 a month, plan B R149 (src/lib/domain/price-group.ts). The value
 * is put there by hand, so the key never sits in Terraform state. Local runs
 * and tests can set PAYSTACK_SECRET_KEY, PAYSTACK_PLAN_A and PAYSTACK_PLAN_B.
 *
 * Never logged: her email, the key, Paystack's messages.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import {
  isCustomerCode,
  isPaystackCheckoutUrl,
  isPaystackManageUrl,
  isPlanCode,
  isSubscriptionCode,
  isoTime,
  isTestSecretKey,
  isVisitorId,
  planFor,
  type CheckoutRequest,
  type LookupStatus,
  type PlanCodes,
  type WebhookOutcome,
  type WebhookSummary,
} from "@/lib/domain/payment";
import {
  PaymentProviderError,
  type ParsedWebhook,
  type PaymentLookup,
  type PaymentProvider,
} from "@/server/integrations/payment-provider";

const DEFAULT_SECRET_ID = "mandi/staging/paystack";
const API = "https://api.paystack.co";
const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 10_000;

export type PaystackConfig = { secretKey: string; plans: PlanCodes };

let cached: { value: PaystackConfig; at: number } | undefined;
let client: SecretsManagerClient | undefined;

function checked(secretKey: unknown, planA: unknown, planB: unknown): PaystackConfig {
  if (!isTestSecretKey(secretKey)) throw new PaymentProviderError("not_test_key");
  if (!isPlanCode(planA) || !isPlanCode(planB)) throw new PaymentProviderError("bad_plan_code");
  return { secretKey, plans: { A: planA, B: planB } };
}

export async function getPaystackConfig(): Promise<PaystackConfig> {
  const localKey = process.env.PAYSTACK_SECRET_KEY;
  if (localKey) return checked(localKey, process.env.PAYSTACK_PLAN_A, process.env.PAYSTACK_PLAN_B);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  client ??= new SecretsManagerClient({ region: process.env.AWS_REGION ?? "af-south-1" });
  const out = await client.send(
    new GetSecretValueCommand({ SecretId: process.env.PAYSTACK_SECRET_ID ?? DEFAULT_SECRET_ID }),
  );
  let parsed: { secret_key?: unknown; plan_codes?: { A?: unknown; B?: unknown } };
  try {
    parsed = JSON.parse(out.SecretString ?? "");
  } catch {
    throw new PaymentProviderError("secret_not_json");
  }
  const value = checked(parsed?.secret_key, parsed?.plan_codes?.A, parsed?.plan_codes?.B);
  cached = { value, at: Date.now() };
  return value;
}

/** Test hook: forget the cached secret. */
export function resetPaystackCache(): void {
  cached = undefined;
}

/** Paystack sometimes returns metadata as a JSON string. */
function metadataOf(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function visitorIdOf(metadata: unknown): string | null {
  const id = metadataOf(metadata).pilot_visitor_id;
  return typeof id === "string" && isVisitorId(id.toLowerCase()) ? id.toLowerCase() : null;
}

/** Failed card attempts on Paystack's page, from the verify call's `log`. */
function failedAttempts(log: unknown): number {
  const errors = log && typeof log === "object" ? (log as Record<string, unknown>).errors : null;
  return typeof errors === "number" && errors > 0 ? errors : 0;
}

/**
 * Paystack's status, as the port's. A transaction she closed after a declined
 * card can still read "abandoned"; its log counts the failed attempts, so it
 * is a failure, not a close without trying.
 */
function lookupStatus(status: unknown, log: unknown): LookupStatus {
  if (status === "abandoned" && failedAttempts(log) > 0) return "failed";
  switch (status) {
    case "success":
      return "success";
    case "failed":
    case "reversed":
      return "failed";
    case "abandoned":
      return "abandoned";
    case "ongoing":
    case "pending":
    case "processing":
    case "queued":
      return "pending";
    default:
      return "unknown";
  }
}

const str = (x: unknown, max = 200): string | null =>
  typeof x === "string" && x.length > 0 && x.length <= max ? x : null;
const int = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) ? x : null);

/**
 * What an event means. Only test-mode events count (`data.domain` is "test").
 * charge.success with status success → paid; charge.failed → failed. Paystack
 * says it may send webhooks for successful transactions only, so a failed
 * card may never produce one.
 */
function outcomeOf(eventType: string, data: Record<string, unknown>): WebhookOutcome {
  if (data.domain !== "test") return "ignore";
  if (eventType === "charge.success" && data.status === "success") return "paid";
  if (eventType === "charge.failed") return "failed";
  return "ignore";
}

/**
 * Stage 8a (TP64b): what lets the server make her "manage my subscription"
 * link. Her customer code from a paid charge (with her visitor id in the
 * metadata), and from subscription.create her subscription code and next
 * payment date. Test-mode events only. Never her email or card.
 */
function subscriptionFields(eventType: string, data: Record<string, unknown>): Partial<WebhookSummary> {
  if (data.domain !== "test") return {};
  const customer = (data.customer && typeof data.customer === "object" ? data.customer : {}) as Record<string, unknown>;
  const customerCode = isCustomerCode(customer.customer_code) ? customer.customer_code : undefined;
  if (!customerCode) return {};
  if (eventType === "charge.success") return { customerCode };
  if (eventType === "subscription.create" && isSubscriptionCode(data.subscription_code)) {
    const next = isoTime(data.next_payment_date);
    return { customerCode, subscriptionCode: data.subscription_code, ...(next ? { nextPaymentAt: next } : {}) };
  }
  return {};
}

export class PaystackProvider implements PaymentProvider {
  readonly name = "paystack" as const;

  constructor(
    private readonly config: () => Promise<PaystackConfig> = getPaystackConfig,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  private async call(path: string, init: RequestInit & { body?: string } = {}): Promise<Record<string, unknown>> {
    const { secretKey } = await this.config();
    let res: Response;
    try {
      res = await this.fetchImpl(`${API}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PaymentProviderError("network");
    }
    if (!res.ok) throw new PaymentProviderError(`http_${res.status}`);
    const json = (await res.json().catch(() => null)) as { status?: unknown; data?: unknown } | null;
    if (json?.status !== true || !json.data || typeof json.data !== "object") {
      throw new PaymentProviderError("bad_response");
    }
    return json.data as Record<string, unknown>;
  }

  async startCheckout(request: CheckoutRequest): Promise<string> {
    const { plans } = await this.config();
    const data = await this.call("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: request.email,
        amount: request.amountCents,
        currency: "ZAR",
        plan: planFor(request.group, plans),
        reference: request.reference,
        channels: ["card"],
        callback_url: request.callbackUrl,
        metadata: {
          pilot_visitor_id: request.visitorId,
          price_group: request.group,
          cancel_action: request.cancelUrl,
        },
      }),
    });
    if (!isPaystackCheckoutUrl(data.authorization_url)) throw new PaymentProviderError("bad_checkout_url");
    return data.authorization_url;
  }

  async lookup(reference: string): Promise<PaymentLookup> {
    const data = await this.call(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" });
    const customer = (data.customer && typeof data.customer === "object" ? data.customer : {}) as Record<string, unknown>;
    return {
      reference,
      status: data.domain === "test" ? lookupStatus(data.status, data.log) : "unknown",
      visitorId: visitorIdOf(data.metadata),
      email: str(customer.email, 254),
      amountCents: int(data.amount),
    };
  }

  /** GET /subscription/:code/manage/link: Paystack's own page for changing her card or cancelling. */
  async manageLink(subscriptionCode: string): Promise<string> {
    if (!isSubscriptionCode(subscriptionCode)) throw new PaymentProviderError("bad_subscription_code");
    const data = await this.call(`/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`, { method: "GET" });
    if (!isPaystackManageUrl(data.link)) throw new PaymentProviderError("bad_manage_url");
    return data.link;
  }

  /** GET /subscription/:code: the next payment date, or null once it is cancelled (or live). */
  async nextPayment(subscriptionCode: string): Promise<string | null> {
    if (!isSubscriptionCode(subscriptionCode)) throw new PaymentProviderError("bad_subscription_code");
    const data = await this.call(`/subscription/${encodeURIComponent(subscriptionCode)}`, { method: "GET" });
    if (data.domain !== "test" || data.status !== "active") return null;
    return isoTime(data.next_payment_date) ?? null;
  }

  /** HMAC-SHA512 of the raw body with the secret key, in `x-paystack-signature`. */
  async verifyWebhook(rawBody: string, headers: Headers): Promise<boolean> {
    const given = headers.get("x-paystack-signature")?.trim().toLowerCase() ?? "";
    if (!/^[0-9a-f]{128}$/.test(given)) return false;
    let secretKey: string;
    try {
      secretKey = (await this.config()).secretKey;
    } catch {
      return false;
    }
    const want = createHmac("sha512", secretKey).update(rawBody, "utf8").digest();
    return timingSafeEqual(Buffer.from(given, "hex"), want);
  }

  parseWebhook(rawBody: string): ParsedWebhook | null {
    let body: { event?: unknown; data?: unknown };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const eventType = str(body?.event, 100);
    if (!eventType || !body.data || typeof body.data !== "object") return null;
    const data = body.data as Record<string, unknown>;

    // Paystack events have no event id of their own: the type plus the
    // transaction id names one event, so a resend has the same id. Without
    // a transaction id, a hash of the body stands in.
    const txId = int(data.id) ?? str(data.id as unknown, 64);
    const eventId = `${eventType}:${txId ?? createHash("sha256").update(rawBody).digest("hex")}`;

    const plan = data.plan && typeof data.plan === "object" ? (data.plan as Record<string, unknown>).plan_code : data.plan;
    const summary: WebhookSummary = {
      outcome: outcomeOf(eventType, data),
      reference: str(data.reference),
      visitorId: visitorIdOf(data.metadata),
      amountCents: int(data.amount),
      status: str(data.status, 40),
      plan: str(plan, 64),
      ...subscriptionFields(eventType, data),
    };
    return { eventId, eventType, summary };
  }
}
