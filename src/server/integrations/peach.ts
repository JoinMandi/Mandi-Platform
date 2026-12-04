/**
 * The Peach Payments adapter for the payment port: empty on purpose (Stage 3b).
 * It is here so the port has a second implementation to keep it honest.
 * Nothing calls Peach; every method refuses until it is built.
 */
import type { CheckoutRequest } from "@/lib/domain/payment";
import {
  PaymentProviderError,
  type ParsedWebhook,
  type PaymentLookup,
  type PaymentProvider,
} from "@/server/integrations/payment-provider";

export class PeachProvider implements PaymentProvider {
  readonly name = "peach" as const;

  async startCheckout(_request: CheckoutRequest): Promise<string> {
    throw new PaymentProviderError("not_built");
  }

  async lookup(_reference: string): Promise<PaymentLookup> {
    throw new PaymentProviderError("not_built");
  }

  /** No Peach event is ever accepted until the adapter is built. */
  async verifyWebhook(_rawBody: string, _headers: Headers): Promise<boolean> {
    return false;
  }

  parseWebhook(_rawBody: string): ParsedWebhook | null {
    return null;
  }

  async manageLink(_subscriptionCode: string): Promise<string> {
    throw new PaymentProviderError("not_built");
  }

  async nextPayment(_subscriptionCode: string): Promise<string | null> {
    throw new PaymentProviderError("not_built");
  }
}
