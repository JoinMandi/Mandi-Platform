import { notFound } from "next/navigation";
import { nativeSigninOn } from "@/lib/domain/signin";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign in · Mandi",
  robots: { index: false, follow: false },
};

/**
 * Native sign-in (Stage 5a, on for everyone from Stage 5). Only with
 * NATIVE_SIGNIN_ENABLED=false are these pages a 404 and /auth/login uses
 * Cognito's hosted page.
 * Each step draws its own split (layout spec F), so the layout only gates.
 */
export default function SigninLayout({ children }: { children: React.ReactNode }) {
  if (!nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) notFound();
  return <>{children}</>;
}
