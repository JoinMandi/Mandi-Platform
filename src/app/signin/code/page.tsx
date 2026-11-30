import { redirect } from "next/navigation";
import { CodeForm } from "@/components/signin/SigninForms";
import { readPendingSignin } from "@/server/auth/signin-state";

/** SOFTWARE_TOKEN_MFA: the 6-digit code from her authenticator app. */
export default async function SigninCodePage() {
  const pending = await readPendingSignin();
  if (pending?.step !== "mfa") redirect("/signin");
  return <CodeForm />;
}
