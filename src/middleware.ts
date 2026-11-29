import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FIRST_TOUCH_COOKIE, LONG_COOKIE_MAX_AGE } from "@/lib/cookies";
import { NOT_FOUND_PATH, isFilePath, routeFor, siteMode } from "@/lib/domain/site";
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
  // Images, fonts and other files are not landings either.
  if (isFilePath(req.nextUrl.pathname)) return;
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

  // Campaign landing paths (/kyknet, /fb, /rooirose, /share) open the landing.
  // The query string (utm tags) is kept on the redirect, and the first-touch
  // cookie set on this response still records the campaign path.
  if (campaignForPath(path)) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // Which site this deployment is (MANDI_SITE). Unset means public.
  const site = routeFor(siteMode(process.env.MANDI_SITE), path);
  if (site.kind === "notFound") {
    // A path with no page renders the app's not-found page with a 404.
    const url = req.nextUrl.clone();
    url.pathname = NOT_FOUND_PATH;
    url.search = "";
    return NextResponse.rewrite(url);
  }
  if (site.kind === "rewrite") {
    const url = req.nextUrl.clone();
    url.pathname = site.to;
    return NextResponse.rewrite(url);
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
  // Every request except built chunks and the image optimiser, so the site
  // allowlist also sees dotted paths (a dynamic route can match /x/y.png) and
  // the first landing is captured wherever she arrives.
  matcher: ["/((?!_next/static/|_next/image).*)"],
};
