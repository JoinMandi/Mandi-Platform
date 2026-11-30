import { NextResponse } from "next/server";
import { paystackPocOn } from "@/lib/domain/payment";
import { emailContext } from "@/server/email";
import { handlePaymentReturn } from "@/server/payments";
import { currentVisitor } from "@/server/visitor";

export const dynamic = "force-dynamic";

/**
 * Back from Paystack (Stage 3b): its callback (`?reference=…&trxref=…`) and
 * its cancel action (`?reference=…`, set by us) both land here. Looks the
 * attempt up (read only), records a verified failed attempt as
 * payment_failed, never paid, and sends her to the success, failed or
 * paywall screen. Off unless PAYSTACK_POC_ENABLED is "true".
 */
export async function GET(req: Request) {
  const origin = emailContext().origin;
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, origin), { status: 303, headers: { "cache-control": "no-store" } });

  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return to("/join");
  const params = new URL(req.url).searchParams;
  const reference = params.get("reference") ?? params.get("trxref");
  return to(await handlePaymentReturn(await currentVisitor(), reference));
}
