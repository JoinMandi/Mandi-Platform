import { redirect } from "next/navigation";
import { nativeSigninOn } from "@/lib/domain/signin";

/**
 * Entry point. With NATIVE_SIGNIN_ENABLED=true it opens Mandi's own sign-in
 * page; otherwise (the default) it hands off to the Cognito hosted UI.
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
