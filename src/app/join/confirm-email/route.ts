import { NextResponse } from "next/server";
import { confirmMemberEmail, cognitoErrorName } from "@/server/auth/cognito-native";
import { readEmailConfirmToken } from "@/server/auth/email-confirm";

export const dynamic = "force-dynamic";

/**
 * "Confirm my email and go to my Mandi" in the welcome email (TP36). A good
 * link marks her email verified in Cognito. Either way she lands on her Mandi
 * (sign-in first if needed). Mail scanners may open it too: it only ever
 * confirms the address it was sent to. Logs carry error names only.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sub = readEmailConfirmToken(url.searchParams.get("token"));
  if (!sub) {
    console.warn("[join] email confirm link refused");
  } else {
    try {
      await confirmMemberEmail(sub);
    } catch (error) {
      console.error(`[join] email confirm failed: ${cognitoErrorName(error)}`);
    }
  }
  const origin = process.env.APP_URL?.replace(/\/$/, "") || url.origin;
  return NextResponse.redirect(new URL("/my-journey", origin), 303);
}
