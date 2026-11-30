import Link from "next/link";
import NavBar from "@/components/NavBar";
import { paystackPocOn } from "@/lib/domain/payment";

// The flag is read per request, not baked in at build time.
export const dynamic = "force-dynamic";

// With PAYSTACK_POC_ENABLED on, Paystack brings her back here after its hosted
// page. This page does not check the payment (Stage 3a stops at the redirect),
// so it says only that the test is done.
export default function SuccessPage() {
  const paystackOn = paystackPocOn(process.env.PAYSTACK_POC_ENABLED);
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12 text-center">
          <h1 className="font-display text-3xl text-brown">Welcome to Mandi</h1>
          <p className="text-brown/70 text-sm mt-2">
            {paystackOn ? (
              <>Thank you. You&rsquo;re back from Paystack. This was a test, so no real money moved. We&rsquo;re so glad you&rsquo;re here.</>
            ) : (
              <>Payment isn&rsquo;t switched on yet. Nothing was charged. We&rsquo;re so glad you&rsquo;re here.</>
            )}
          </p>
          <Link href="/join/account" className="block mt-6 rounded-full bg-terra text-cream px-6 py-3 text-sm">
            Create my account
          </Link>
        </div>
      </main>
    </>
  );
}
