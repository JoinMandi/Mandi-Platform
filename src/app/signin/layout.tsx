import { notFound } from "next/navigation";
import NavBar from "@/components/NavBar";
import { nativeSigninOn } from "@/lib/domain/signin";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign in · Mandi",
  robots: { index: false, follow: false },
};

/**
 * Native sign-in (Stage 5a). Off unless NATIVE_SIGNIN_ENABLED is "true":
 * then these pages are a 404 and /auth/login uses Cognito's hosted page.
 */
export default function SigninLayout({ children }: { children: React.ReactNode }) {
  if (!nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) notFound();
  return (
    <main className="min-h-screen bg-cream">
      <NavBar />
      <div className="flex items-start justify-center px-4 py-12 sm:py-20">
        <div className="w-full max-w-md rounded-4xl bg-cream-soft p-7 shadow-warm-xl sm:p-10">
          {children}
        </div>
      </div>
    </main>
  );
}
