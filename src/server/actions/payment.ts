"use server";

import { redirect } from "next/navigation";
import { isPaystackCheckoutUrl, normalisePayerEmail, paystackPocOn } from "@/lib/domain/payment";
import { beginCheckout, retryCheckout, type CheckoutOutcome } from "@/server/payments";
import { currentVisitor } from "@/server/visitor";

export type PaymentFormState = { error?: "off" | "visitor" | "email" | "emailRejected" | "failed" };

/** Paystack answers http_400 on initialise when it will not take her email. */
const EMAIL_REJECTED = "http_400";

/**
 * After a successful start, she leaves for the provider's hosted checkout
 * (a checkout.paystack.com URL only, checked in the adapter and here). Already paid: on to
 * the success screen. Nothing she typed goes into a URL or a log.
 */
function finish(outcome: CheckoutOutcome): PaymentFormState {
  // Checked again here: we only ever redirect to Paystack's hosted checkout.
  if (outcome.kind === "redirect" && isPaystackCheckoutUrl(outcome.url)) redirect(outcome.url);
  if (outcome.kind === "paid") redirect("/join/success");
  return { error: "failed" };
}

/**
 * "Join Mandi" on the paywall (Stage 3b): her email, then Paystack's hosted
 * page for her price group's plan, card only. Only when PAYSTACK_POC_ENABLED
 * is exactly "true", and only for a visitor with a pilot visitor id (she has
 * given C1). Her email goes to Paystack only: it is not stored or logged.
 */
export async function startPayment(_prev: PaymentFormState, form: FormData): Promise<PaymentFormState> {
  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return { error: "off" };
  const email = normalisePayerEmail(form.get("email"));
  if (!email) return { error: "email" };
  const visitor = await currentVisitor();
  if (!visitor) return { error: "visitor" };
  const outcome = await beginCheckout(visitor, email);
  // Only here, where she can fix the address. beginCheckout logs the code only.
  if (outcome.kind === "error" && outcome.code === EMAIL_REJECTED) return { error: "emailRejected" };
  return finish(outcome);
}

/**
 * "Try another card" and "Try the same card again" on the failed screen: both
 * start a new Paystack attempt with the email from the attempt that failed,
 * looked up by its reference (only if that attempt was hers).
 */
export async function retryPayment(_prev: PaymentFormState, form: FormData): Promise<PaymentFormState> {
  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return { error: "off" };
  const visitor = await currentVisitor();
  if (!visitor) return { error: "visitor" };
  const reference = form.get("reference");
  if (typeof reference !== "string" || reference.length === 0) redirect("/join");
  return finish(await retryCheckout(visitor, reference));
}
