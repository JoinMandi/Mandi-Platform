import Link from "next/link";
import { redirect } from "next/navigation";
import NavBar from "@/components/NavBar";
import { PaymentConfirming, PaymentSuccess } from "@/components/join/PaymentScreens";
import { paystackPocOn, randsFromCents } from "@/lib/domain/payment";
import { paymentReturn } from "@/server/payments";
import { currentVisitor } from "@/server/visitor";

export const dynamic = "force-dynamic";

type Search = { reference?: string | string[]; trxref?: string | string[] };

function referenceOf(search: Search): string | null {
  const value = search.reference ?? search.trxref;
  return typeof value === "string" ? value : null;
}

/**
 * Paystack's callback. With PAYSTACK_POC_ENABLED on, this page only reads:
 * her journey (the webhook alone marks her paid) and Paystack's verify call
 * for the reference she came back with. Opening it directly marks nothing.
 */
export default async function SuccessPage({ searchParams }: { searchParams: Search }) {
  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return <PaymentOff />;

  const visitor = await currentVisitor();
  if (!visitor) redirect("/join");
  const reference = referenceOf(searchParams);
  const back = await paymentReturn(visitor, reference);

  if (back.view === "failed") {
    redirect(reference ? `/join/failed?reference=${encodeURIComponent(reference)}` : "/join/failed");
  }
  if (back.view === "paywall") redirect("/join");

  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12">
          {back.view === "success" ? (
            <PaymentSuccess amount={randsFromCents(back.amountCents)} />
          ) : (
            <PaymentConfirming />
          )}
        </div>
      </main>
    </>
  );
}

function PaymentOff() {
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12 text-center">
          <h1 className="font-display text-3xl text-brown">Welcome to Mandi</h1>
          <p className="text-brown/70 text-sm mt-2">
            Payment isn&rsquo;t switched on yet. Nothing was charged. We&rsquo;re so glad you&rsquo;re here.
          </p>
          <Link href="/join/account" className="block mt-6 rounded-full bg-terra text-cream px-6 py-3 text-sm">
            Create my account
          </Link>
        </div>
      </main>
    </>
  );
}
