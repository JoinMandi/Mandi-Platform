import { redirect } from "next/navigation";
import { AppSetupForm } from "@/components/signin/SigninForms";
import { groupSecret, otpauthUri } from "@/lib/domain/signin";
import { qrSvgPath } from "@/server/auth/qr";
import { readPendingSignin } from "@/server/auth/signin-state";

/**
 * MFA_SETUP: the QR code is drawn here on our server from the otpauth link,
 * with the text key under it. The secret is never sent to another service.
 */
export default async function SetUpAppPage() {
  const pending = await readPendingSignin();
  if (pending?.step !== "setupMfa" || !pending.totpSecret) redirect("/signin");
  const link = otpauthUri({
    issuer: "Mandi",
    account: pending.email,
    secret: pending.totpSecret,
  });
  return (
    <AppSetupForm qr={qrSvgPath(link)} secretGrouped={groupSecret(pending.totpSecret)} />
  );
}
