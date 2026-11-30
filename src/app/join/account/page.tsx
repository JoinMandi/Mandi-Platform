import { redirect } from "next/navigation";
import { AccountScreen } from "@/components/join/JoiningScreens";
import { hasPaid } from "@/lib/domain/payment";
import { nativeSigninOn } from "@/lib/domain/signin";
import { getSessionUser } from "@/server/auth";
import { currentJourneyStep } from "@/server/journey-events";
import { paidEmailFor } from "@/server/payments";
import { currentVisitor } from "@/server/visitor";

export const dynamic = "force-dynamic";

/**
 * TP21, step 1 of 3: her Mandi account, after she has paid. Her email is the
 * one she gave Paystack, read back by her payment's reference (never stored).
 */
export default async function AccountPage() {
  if (!nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) redirect("/auth/signup");
  if (await getSessionUser()) redirect("/join/what-matters");
  const visitor = await currentVisitor();
  if (!visitor || !hasPaid(await currentJourneyStep(visitor.visitor_id))) redirect("/join");
  const email = (await paidEmailFor(visitor)) ?? "";
  return <AccountScreen email={email} />;
}
