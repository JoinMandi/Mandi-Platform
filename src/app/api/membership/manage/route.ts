/**
 * "Change or cancel my membership" (TP64b). Makes a fresh link to Paystack's
 * own page for her subscription, on the server, each time she asks, and
 * sends her there. Without a subscription on record (or if Paystack doesn't
 * answer) she goes back to Me with a short note.
 */
import { NextResponse } from "next/server";
import { subscriptionForVisitor } from "@/server/data/member-subscriptions";
import { withService } from "@/server/db/withUser";
import { emailContext } from "@/server/email";
import { getPaymentProvider } from "@/server/integrations/payments";
import { requireMember } from "@/server/member";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await requireMember("/my-journey/me");
  // APP_URL, not the request host: TLS ends at Caddy.
  const back = new URL("/my-journey/me?manage=error", emailContext().origin);
  if (!m.visitor) return NextResponse.redirect(back, 303);
  try {
    const sub = await withService((db) => subscriptionForVisitor(db, m.visitor!.visitor_id));
    if (!sub?.subscription_code) return NextResponse.redirect(back, 303);
    const link = await getPaymentProvider(sub.provider).manageLink(sub.subscription_code);
    return NextResponse.redirect(link, 303);
  } catch {
    console.error("[member] manage link failed");
    return NextResponse.redirect(back, 303);
  }
}
