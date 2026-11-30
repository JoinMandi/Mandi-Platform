import { redirect } from "next/navigation";
import { nativeSigninOn } from "@/lib/domain/signin";

/**
 * Entry point for members and staff: Mandi's own sign-in page. Only
 * NATIVE_SIGNIN_ENABLED=false hands off to the Cognito hosted UI instead.
 */
export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string };
}) {
  const query = new URLSearchParams();
  if (searchParams.next) query.set("next", searchParams.next);
  const suffix = query.toString();
  const target = nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)
    ? "/signin"
    : "/auth/sso/login";
  redirect(`${target}${suffix ? `?${suffix}` : ""}`);
}
