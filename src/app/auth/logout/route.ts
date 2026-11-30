import { NextResponse } from "next/server";
import { nativeSigninOn } from "@/lib/domain/signin";
import { logoutUrl } from "@/server/auth/cognito";
import { getSession } from "@/server/auth/session";

/**
 * Ends her Mandi session. With native sign-in there is no hosted-UI session
 * to end, so she comes straight back to our own signed-out page.
 */
async function signOut(req: Request) {
  const session = await getSession();
  session.destroy();
  if (nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) {
    return NextResponse.redirect(new URL("/auth/logged-out", appOrigin(req)));
  }
  try {
    return NextResponse.redirect(logoutUrl());
  } catch {
    return NextResponse.redirect(new URL("/", req.url));
  }
}

export async function GET(req: Request) {
  return signOut(req);
}

export async function POST(req: Request) {
  return signOut(req);
}

/** APP_URL when set (behind Caddy the request URL can be the internal host). */
function appOrigin(req: Request): string {
  return process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}
