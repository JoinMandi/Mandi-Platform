/**
 * Price groups for the v4 paywall test. A visitor's group is derived from her
 * visitor id with a stable hash, so the same id always lands in the same
 * group. The application stores the group the first time it is assigned and
 * reads the stored value after that; this function only decides it once.
 * Pure — no I/O.
 */

export const PRICE_GROUPS = ["A", "B"] as const;
export type PriceGroup = (typeof PRICE_GROUPS)[number];

/** Changing the salt re-randomises everyone; bump it only for a new experiment. */
const SALT = "price-group-v1";

/** FNV-1a 32-bit, then the murmur3 finaliser so every output bit is mixed. */
function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function isPriceGroup(value: unknown): value is PriceGroup {
  return typeof value === "string" && (PRICE_GROUPS as readonly string[]).includes(value);
}

export function assignPriceGroup(visitorId: string): PriceGroup {
  const h = hash32(`${SALT}:${visitorId.trim().toLowerCase()}`);
  return PRICE_GROUPS[h % PRICE_GROUPS.length];
}
