import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/signin/SigninForms";
import { readPasswordResetToken } from "@/server/auth/password-reset-link";

export const dynamic = "force-dynamic";

/** The link must never leave in a Referer header. */
export const metadata: Metadata = { referrer: "no-referrer" };

/**
 * Forgot password, from Mandi's emailed link. The token is checked here only
 * to choose the screen (read only); the save checks it again and uses it once.
 */
export default function ResetPasswordPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = typeof searchParams.token === "string" && readPasswordResetToken(searchParams.token) ? searchParams.token : null;
  return <ResetPasswordForm token={token} />;
}
