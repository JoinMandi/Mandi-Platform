/**
 * Where a visitor first arrived from. The first landing path and host are
 * captured once (first touch) and carried in a cookie until she starts a
 * questionnaire run. Pure — no I/O, safe for the edge middleware.
 */

/** Campaign landing paths and the source each one records. */
export const LANDING_SOURCES = {
  "/kyknet": "kyknet",
  "/fb": "fb",
  "/rooirose": "rooirose",
  "/share": "share",
} as const;

export type CampaignSource = (typeof LANDING_SOURCES)[keyof typeof LANDING_SOURCES];
/** Anything that did not arrive through a campaign path. */
export type Source = CampaignSource | "direct";

export type FirstTouch = { source: Source; path: string; host: string };

const MAX_PATH = 200;
const MAX_HOST = 253;

function normalisePath(path: string): string {
  const lower = path.toLowerCase();
  return lower.length > 1 && lower.endsWith("/") ? lower.slice(0, -1) : lower;
}

/** The campaign path she landed on, or null for any other path. */
export function campaignForPath(path: string): CampaignSource | null {
  const key = normalisePath(path) as keyof typeof LANDING_SOURCES;
  return Object.prototype.hasOwnProperty.call(LANDING_SOURCES, key)
    ? LANDING_SOURCES[key]
    : null;
}

export function sourceForPath(path: string): Source {
  return campaignForPath(path) ?? "direct";
}

function cleanHost(host: string): string {
  const h = host.trim().toLowerCase();
  return /^[a-z0-9.-]+(:\d{1,5})?$/.test(h) && h.length <= MAX_HOST ? h : "";
}

function cleanPath(path: string): string {
  // Path only: never keep a query string (questionnaire URLs can carry answers).
  const p = normalisePath(path.split(/[?#]/)[0] ?? "");
  return p.startsWith("/") && p.length <= MAX_PATH && /^[\x21-\x7e]*$/.test(p) ? p : "";
}

export function firstTouch(path: string, host: string): FirstTouch | null {
  const p = cleanPath(path);
  const h = cleanHost(host);
  if (!p || !h) return null;
  return { source: sourceForPath(p), path: p, host: h };
}

/** Cookie value: `path|host`. The source is re-derived when read. */
export function encodeFirstTouch(touch: FirstTouch): string {
  return `${touch.path}|${touch.host}`;
}

export function decodeFirstTouch(raw: string | null | undefined): FirstTouch | null {
  if (!raw) return null;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const bar = value.lastIndexOf("|");
  if (bar <= 0) return null;
  return firstTouch(value.slice(0, bar), value.slice(bar + 1));
}
