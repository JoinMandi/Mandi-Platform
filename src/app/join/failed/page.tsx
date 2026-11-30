import Link from "next/link";
import { redirect } from "next/navigation";
import NavBar from "@/components/NavBar";
import { PaymentFailed } from "@/components/join/PaymentScreens";
import { isPaymentReference, paystackPocOn } from "@/lib/domain/payment";
import { paymentReturn } from "@/server/payments";
import { currentVisitor } from "@/server/visitor";

export const dynamic = "force-dynamic";

/**
 * TP33. With PAYSTACK_POC_ENABLED on, this page only reads her state: paid
 * goes to the success screen, a payment still being confirmed goes there too.
 * Both buttons start a new Paystack attempt.
 */
export default async function FailedPage({ searchParams }: { searchParams: { reference?: string | string[] } }) {
  if (!paystackPocOn(process.env.PAYSTACK_POC_ENABLED)) return <FailedOff />;

  const visitor = await currentVisitor();
  if (!visitor) redirect("/join");
  const raw = searchParams.reference;
  const reference = typeof raw === "string" && isPaymentReference(raw) ? raw : null;
  const back = await paymentReturn(visitor, reference);

  if (back.view === "success") redirect("/join/success");
  if (back.view === "confirming") redirect(`/join/success?reference=${encodeURIComponent(reference ?? "")}`);
  if (back.view === "paywall") redirect("/join");

  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12">
          <PaymentFailed reference={reference} />
        </div>
      </main>
    </>
  );
}

function FailedOff() {
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12 text-center">
          <h1 className="font-display text-2xl text-brown">The payment didn&rsquo;t go through</h1>
          <p className="text-brown/70 text-sm mt-2">
            It happens, and it isn&rsquo;t your fault. Usually the bank just didn&rsquo;t approve it. Nothing was taken from your account.
          </p>
          <div className="space-y-3 mt-6">
            <Link href="/join/pay" className="block rounded-full bg-terra text-cream px-6 py-3 text-sm">
              Try another card
            </Link>
            <Link href="/join/pay" className="block rounded-full border border-brown/20 text-brown px-6 py-3 text-sm">
              Try the same card again
            </Link>
          </div>
          <p className="text-brown/60 text-xs mt-6">Still stuck? hello@joinmandi.com</p>
        </div>
      </main>
    </>
  );
}
