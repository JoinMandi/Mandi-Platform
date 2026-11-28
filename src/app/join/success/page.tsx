import Link from "next/link";
import NavBar from "@/components/NavBar";

export default function SuccessPage() {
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
