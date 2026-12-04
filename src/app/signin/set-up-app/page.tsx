import { redirect } from "next/navigation";
import { AppSetupForm } from "@/components/signin/SigninForms";
import { ME_PATH, groupSecret, otpauthUri } from "@/lib/domain/signin";
import { qrSvgPath } from "@/server/auth/qr";
import { readPendingSignin } from "@/server/auth/signin-state";

/**
 * Setting up her app: the QR code is drawn here on our server from the
 * otpauth link, with the text key under it. The secret is never sent to
 * another service. Reached from Cognito's MFA_SETUP, from staff sign-in
 * without a code, or from Me when a member chooses it (she can step back).
 */
export default async function SetUpAppPage() {
  const pending = await readPendingSignin();
  if (pending?.step !== "setupMfa" || !pending.totpSecret) redirect("/signin");
  const link = otpauthUri({
    issuer: "Mandi",
    account: pending.email || "Mandi",
    secret: pending.totpSecret,
  });
  return (
    <AppSetupForm
      qr={qrSvgPath(link)}
      secretGrouped={groupSecret(pending.totpSecret)}
      backTo={pending.account?.chosen ? ME_PATH : null}
    />
  );
}
