/**
 * Picks the payment adapter: PAYMENT_PROVIDER, Paystack when unset. Server only.
 */
import {
  isPaymentProviderName,
  type PaymentProvider,
  type PaymentProviderName,
} from "@/server/integrations/payment-provider";
import { PaystackProvider } from "@/server/integrations/paystack";
import { PeachProvider } from "@/server/integrations/peach";

let paystack: PaystackProvider | undefined;
let peach: PeachProvider | undefined;

export function providerName(value: string | undefined = process.env.PAYMENT_PROVIDER): PaymentProviderName {
  return isPaymentProviderName(value) ? value : "paystack";
}

export function getPaymentProvider(name: PaymentProviderName = providerName()): PaymentProvider {
  if (name === "peach") return (peach ??= new PeachProvider());
  return (paystack ??= new PaystackProvider());
}
