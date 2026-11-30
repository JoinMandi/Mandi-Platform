import Link from "next/link";
import NavBar from "@/components/NavBar";
import PaystackStartForm from "@/components/join/PaystackStartForm";
import { paystackPocOn } from "@/lib/domain/payment";

// The flag is read per request, not baked in at build time.
export const dynamic = "force-dynamic";

// No card fields are collected here on purpose: with PAYSTACK_POC_ENABLED on,
// the button sends her to Paystack's hosted page (Stage 3a, test mode). Off,
// this is the placeholder it has always been.
export default function PayPage() {
  const paystackOn = paystackPocOn(process.env.PAYSTACK_POC_ENABLED);
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12">
          <div className="bg-cream-soft rounded-3xl p-6">
            <p className="text-brown/60 text-sm">Mandi membership, monthly</p>
            <p className="font-display text-3xl text-brown mt-1">R149.00 <span className="text-sm text-brown/60">/ month</span></p>
            {paystackOn ? (
              <PaystackStartForm />
            ) : (
              <>
                <p className="text-brown/70 text-sm mt-5">
                  Payment is not switched on yet. You will not be charged.
                </p>
                <Link href="/join/success" className="block text-center mt-5 rounded-full bg-terra text-cream px-6 py-3 text-sm font-semibold">
                  Continue
                </Link>
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
