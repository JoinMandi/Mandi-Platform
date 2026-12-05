import { NextResponse } from "next/server";
import {
  cognitoConfig,
  exchangeCode,
  poolRequiresMfa,
  verifyIdToken,
} from "@/server/auth/cognito";
import { appCodeOn } from "@/server/auth/cognito-native";
import { getSession } from "@/server/auth/session";
import { startUserSession } from "@/server/auth/user-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  // Redirect against the public origin. Behind Caddy req.url is the internal
  // host (0.0.0.0:3000), which is unreachable from the browser.
  const appUrl = cognitoConfig().appUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const session = await getSession();
  const pending = session.oauth;
  if (!code || !state || !pending || pending.state !== state) {
    return NextResponse.redirect(new URL("/auth/login?error=state", appUrl));
  }

  try {
    const tokens = await exchangeCode(code, pending.verifier);
    const claims = await verifyIdToken(tokens.id_token, pending.nonce);
    const sub = String(claims.sub);
    const email = typeof claims.email === "string" ? claims.email : null;
    // Prefer the token's own amr when the pool reports it (Cognito is rolling
    // this out). Otherwise: the pool's MFA is OPTIONAL, so Cognito asked for
    // a code only if this account has TOTP turned on (no remembered devices).
    // A failed lookup counts as no code, so the admin gate fails closed.
    const tokenAmr = Array.isArray(claims.amr) ? claims.amr.map(String) : [];
    const askedForCode =
      tokenAmr.length > 0 ||
      (await poolRequiresMfa()) ||
      (await appCodeOn(sub).catch(() => false));
    const amr = tokenAmr.length > 0 ? tokenAmr : askedForCode ? ["mfa"] : [];

    await startUserSession({ sub, email, amr, accessToken: tokens.access_token });

    return NextResponse.redirect(new URL(pending.next, appUrl));
  } catch (error) {
    console.error("[auth] callback failed", error);
    return NextResponse.redirect(new URL("/auth/login?error=callback", appUrl));
  }
}
