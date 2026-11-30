import { redirect } from "next/navigation";
import Paywall from "@/components/join/Paywall";
import { paystackPocOn, randsFromCents } from "@/lib/domain/payment";
import { PRICE_CENTS_BY_GROUP } from "@/lib/domain/price-group";
import { currentVisitor } from "@/server/visitor";

// Her price group and the payment flag are read per request.
export const dynamic = "force-dynamic";

/**
 * TP27, the paywall. The price is her stored price group's, from
 * PRICE_CENTS_BY_GROUP: the same visitor always sees the same price. With no
 * visitor (no C1 on this device) there is no price to show and nothing she
 * could pay for, so she goes to /consent first.
 */
export default async function JoinPage() {
  const visitor = await currentVisitor();
  if (!visitor) redirect("/consent");
  return (
    <Paywall
      price={randsFromCents(PRICE_CENTS_BY_GROUP[visitor.price_group])}
      paystackOn={paystackPocOn(process.env.PAYSTACK_POC_ENABLED)}
    />
  );
}
