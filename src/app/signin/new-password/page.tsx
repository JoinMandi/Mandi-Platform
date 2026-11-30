import { redirect } from "next/navigation";
import { NewPasswordForm } from "@/components/signin/SigninForms";
import { readPendingSignin } from "@/server/auth/signin-state";

/** NEW_PASSWORD_REQUIRED: invited staff choose their own password. */
export default async function NewPasswordPage() {
  const pending = await readPendingSignin();
  if (pending?.step !== "newPassword") redirect("/signin");
  return <NewPasswordForm />;
}
