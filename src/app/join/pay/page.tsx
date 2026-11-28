import Link from "next/link";
import NavBar from "@/components/NavBar";

// Placeholder until stage 3 wires real payment. No card fields are collected
// here on purpose: staging must never invite anyone to type card details.
export default function PayPage() {
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="max-w-md mx-auto px-6 py-12">
          <div className="bg-cream-soft rounded-3xl p-6">
            <p className="text-brown/60 text-sm">Mandi membership, monthly</p>
            <p className="font-display text-3xl text-brown mt-1">R149.00 <span className="text-sm text-brown/60">/ month</span></p>
            <p className="text-brown/70 text-sm mt-5">
              Payment is not switched on yet. You will not be charged.
            </p>
            <Link href="/join/success" className="block text-center mt-5 rounded-full bg-terra text-cream px-6 py-3 text-sm font-semibold">
              Continue
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
