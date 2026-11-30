"use server";

import { redirect } from "next/navigation";
import { buildInitializeBody, paystackPocOn } from "@/lib/domain/payment";
import { emailContext } from "@/server/email";
import {
  getPaystackConfig,
  initializeTransaction,
  PaystackError,
} from "@/server/integrations/paystack";
import { currentVisitor } from "@/server/visitor";

export type StartPaymentState = { error?: "off" | "visitor" | "failed" };

/**
 * Stage 3a: starts one Paystack test-mode subscription and sends her to
 * Paystack's hosted page (card only). Paystack brings her back to
 * /join/success. No card details ever touch a Mandi page.
 *
 * Only when PAYSTACK_POC_ENABLED is exactly "true", and only for a visitor
 * who already has her pilot visitor id (set once she gives C1); her id goes
 * in the transaction metadata. Nothing is written to the database here.
 */
export async function startPaystackSubscription(
  _prev: StartPaymentState,
  _form: FormData,
): Promise<StartPaymentState> {
  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return { error: "off" };

  const visitor = await currentVisitor();
  if (!visitor) return { error: "visitor" };

  let checkoutUrl: string;
  try {
    const config = await getPaystackConfig();
    checkoutUrl = await initializeTransaction(
      config,
      buildInitializeBody({
        visitorId: visitor.visitor_id,
        planCode: config.planCode,
        origin: emailContext().origin,
      }),
    );
  } catch (error) {
    const code = error instanceof PaystackError ? error.code : error instanceof Error ? error.name : "unknown";
    console.error(`[paystack] initialize failed: ${code}`);
    return { error: "failed" };
  }
  redirect(checkoutUrl);
}
