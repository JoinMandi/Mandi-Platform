/**
 * The payment port (Stage 3b). One interface, so Paystack or Peach Payments
 * can be chosen by config (PAYMENT_PROVIDER, Paystack by default). Server only.
 *
 * Adapters never log an email, a card detail or a provider's message: errors
 * carry a short code only (PaymentProviderError).
 */
import type { CheckoutRequest, LookupStatus, WebhookSummary } from "@/lib/domain/payment";

export const PAYMENT_PROVIDERS = ["paystack", "peach"] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

/** The verify call's answer for one reference. `email` is never logged. */
export interface PaymentLookup {
  reference: string;
  status: LookupStatus;
  visitorId: string | null;
  email: string | null;
  amountCents: number | null;
}

/** A signed webhook event, cut down to what we keep. */
export interface ParsedWebhook {
  eventId: string;
  eventType: string;
  summary: WebhookSummary;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  /** Starts one hosted checkout; returns the provider's checkout URL (checked). */
  startCheckout(request: CheckoutRequest): Promise<string>;
  /** Read-only lookup of one payment by our reference. */
  lookup(reference: string): Promise<PaymentLookup>;
  /** True only when the signature matches the raw body exactly as received. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<boolean>;
  /** Null when the (already verified) body is not an event we can store. */
  parseWebhook(rawBody: string): ParsedWebhook | null;
  /**
   * Stage 8a (TP64b): a link to the provider's own page where she changes her
   * card or cancels this subscription. Made on the server, each time she asks.
   */
  manageLink(subscriptionCode: string): Promise<string>;
  /** Her subscription's next payment date (ISO), or null when none is due (cancelled). */
  nextPayment(subscriptionCode: string): Promise<string | null>;
}

/** Carries a short code only: never the provider's message, never a key or an email. */
export class PaymentProviderError extends Error {
  constructor(readonly code: string) {
    super(`payment provider: ${code}`);
    this.name = "PaymentProviderError";
  }
}

export function isPaymentProviderName(value: unknown): value is PaymentProviderName {
  return typeof value === "string" && (PAYMENT_PROVIDERS as readonly string[]).includes(value);
}
