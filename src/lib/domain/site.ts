/**
 * Two sites from one codebase. MANDI_SITE picks which one a deployment is:
 *
 * - "public" (Netlify, joinmandi.com): only the public pages and static
 *   assets. Everything else is a 404.
 * - "app" (AWS staging): the whole v4 system on plain paths. The public pages
 *   are a 404 there.
 *
 * Anything other than "app", including unset, is public, so a missing setting
 * never exposes the system. Pure: no I/O, safe for the edge middleware.
 */

export type SiteMode = "public" | "app";

export function siteMode(value: string | undefined | null): SiteMode {
  return value?.trim().toLowerCase() === "app" ? "app" : "public";
}

/** Public URL → the page under src/app/site that renders it. */
export const PUBLIC_PAGES: Readonly<Record<string, string>> = {
  "/": "/site",
  "/about": "/site/about",
  "/doctors": "/site/doctors",
  "/privacy": "/site/privacy",
};

/** Where the public pages live in the app tree. Never reachable directly. */
export const PUBLIC_TREE = "/site";

/** No page lives here, so a rewrite to it renders not-found.tsx with a 404. */
export const NOT_FOUND_PATH = "/_not-found-by-site";

/** Public files in /public that the public pages load. */
const PUBLIC_ASSET_DIRS = ["/brand/", "/fonts/", "/gradients/", "/images/", "/team/", "/videos/"];

/**
 * praatmetmandi.co.za is the Afrikaans door (kykNET viewers): with no saved
 * choice, /language asks in Afrikaans with Afrikaans selected.
 */
export function languageForHost(host: string | null | undefined): "af" | null {
  const name = (host ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return name === "praatmetmandi.co.za" || name.endsWith(".praatmetmandi.co.za") ? "af" : null;
}

export type SiteRoute =
  | { kind: "next" }
  | { kind: "rewrite"; to: string }
  | { kind: "notFound" };

const NEXT: SiteRoute = { kind: "next" };
const NOT_FOUND: SiteRoute = { kind: "notFound" };

function normalise(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

function inTree(path: string, tree: string): boolean {
  return path === tree || path.startsWith(`${tree}/`);
}

/** A request for a file rather than a page: its last segment has a dot. */
export function isFilePath(path: string): boolean {
  const last = path.slice(path.lastIndexOf("/") + 1);
  return last.includes(".");
}

function isPublicAsset(path: string): boolean {
  // Framework internals: built chunks, the image optimiser, dev reload.
  if (path.startsWith("/_next/")) return true;
  if (PUBLIC_ASSET_DIRS.some((dir) => path.startsWith(dir))) return true;
  // Root files such as /favicon.ico, /icon.png, /Mandi_Logo.svg. No route in
  // this app is a single dotted segment, so these can only be static files.
  return /^\/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(path);
}

/** What the middleware does with a path in a given mode. */
export function routeFor(mode: SiteMode, rawPath: string): SiteRoute {
  const path = normalise(rawPath);

  if (mode === "app") {
    // The public tree is not part of the system. /privacy is the one page
    // both sites have; on the app it is the plain src/app/privacy page.
    return inTree(path, PUBLIC_TREE) ? NOT_FOUND : NEXT;
  }

  const target = Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, path)
    ? PUBLIC_PAGES[path]
    : undefined;
  if (target) return { kind: "rewrite", to: target };
  if (isPublicAsset(path)) return NEXT;
  return NOT_FOUND;
}
