import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FIRST_TOUCH_COOKIE, LONG_COOKIE_MAX_AGE } from "@/lib/cookies";
import { campaignForPath, encodeFirstTouch, firstTouch } from "@/lib/domain/source";

const SESSION_COOKIE = "mandi_session";

/**
 * Coarse gate only: checks that a sealed session cookie exists and preserves
 * `?next=`. Real role, MFA and ownership checks happen in the server guards
 * and in RLS.
 */
export function middleware(req: NextRequest) {
  const response = route(req);
  rememberFirstTouch(req, response);
  return response;
}

/**
 * First touch: the first path she landed on and the host, kept once in a
 * cookie. No visitor id and nothing identifying is set here; the visitor row
 * is only created after she gives C1.
 */
function rememberFirstTouch(req: NextRequest, response: NextResponse) {
  if (req.cookies.has(FIRST_TOUCH_COOKIE)) return;
  // Server Action POSTs and prefetches are not landings.
  if (req.method !== "GET" || req.headers.has("next-action")) return;
  if (req.nextUrl.pathname.startsWith("/api/")) return;
  const touch = firstTouch(req.nextUrl.pathname, req.headers.get("host") ?? req.nextUrl.host);
  if (!touch) return;
  response.cookies.set(FIRST_TOUCH_COOKIE, encodeFirstTouch(touch), {
    httpOnly: true,
    sameSite: "lax",
    // TLS ends at Caddy, so trust its forwarded scheme.
    secure:
      req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: LONG_COOKIE_MAX_AGE,
  });
}

function route(req: NextRequest): NextResponse {
  const path = req.nextUrl.pathname;

  // Campaign landing paths (/kyknet, /fb, /rooirose, /share) open the v4 flow.
  // The query string (utm tags) is kept on the redirect.
  if (campaignForPath(path)) {
    const url = req.nextUrl.clone();
    url.pathname = "/v4";
    return NextResponse.redirect(url);
  }

  // The old consent screen records no C1, so every link to it opens the v4
  // consent instead. The query string is kept on the redirect.
  if (path === "/consent") {
    const url = req.nextUrl.clone();
    url.pathname = "/v4/consent";
    return NextResponse.redirect(url);
  }

  // Staging serves the v4 flow only. The public landing stays on live
  // (joinmandi.com). Any staging host gets / redirected to /v4.
  const host = req.headers.get("host") ?? "";
  if (host.includes("staging") && path === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/v4";
    return NextResponse.redirect(url);
  }

  // Request log for the app container's CloudWatch stream. Path only, never
  // the query string, because questionnaire URLs can carry answers.
  if (path.startsWith("/api/")) {
    console.log(`${req.method} ${path}`);
  }

  const signedIn = req.cookies.has(SESSION_COOKIE);

  const isProtected =
    path.startsWith("/my-journey") || path.startsWith("/admin");

  if (isProtected && !signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = "/auth/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  if (signedIn && (path === "/auth/login" || path === "/auth/signup")) {
    const url = req.nextUrl.clone();
    const next = req.nextUrl.searchParams.get("next");
    url.pathname =
      next && next.startsWith("/") && !next.startsWith("//") ? next : "/my-journey";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Every page, so the first landing is captured wherever she arrives. Static
  // assets and Next internals are skipped.
  matcher: ["/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)"],
};
