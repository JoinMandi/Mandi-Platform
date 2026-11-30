import { redirect } from "next/navigation";
import { nativeSigninOn } from "@/lib/domain/signin";

/**
 * Members make their account on /join/account after paying (Stage 5), so
 * sign-up starts at the paywall. Only NATIVE_SIGNIN_ENABLED=false keeps the
 * Cognito hosted sign-up.
 */
export default function SignupPage() {
  if (nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) redirect("/join");
  redirect("/auth/sso/login?signup=1&next=/my-journey");
}
