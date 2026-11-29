import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  PRICE_CENTS_BY_GROUP,
  PRICE_GROUPS,
  assignPriceGroup,
  priceCentsFor,
} from "./price-group";

/** Deterministic v4-shaped UUIDs so the split check never flakes. */
function seededUuids(n: number, seed = 0x2026_1214): string[] {
  let s = seed >>> 0;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
  const hex = (v: number) => v.toString(16).padStart(8, "0");
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const h = hex(next()) + hex(next()) + hex(next()) + hex(next());
    ids.push(
      `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`,
    );
  }
  return ids;
}

function split(ids: string[]) {
  const counts = Object.fromEntries(PRICE_GROUPS.map((g) => [g, 0])) as Record<string, number>;
  for (const id of ids) counts[assignPriceGroup(id)] += 1;
  return counts;
}

describe("price groups", () => {
  it("splits 10,000 simulated visitors 50% ± 2%", () => {
    const counts = split(seededUuids(10_000));
    for (const group of PRICE_GROUPS) {
      expect(counts[group] / 10_000).toBeGreaterThanOrEqual(0.48);
      expect(counts[group] / 10_000).toBeLessThanOrEqual(0.52);
    }
  });

  it("splits 10,000 random visitor ids 50% ± 2%", () => {
    const counts = split(Array.from({ length: 10_000 }, () => randomUUID()));
    for (const group of PRICE_GROUPS) {
      expect(counts[group] / 10_000).toBeGreaterThanOrEqual(0.48);
      expect(counts[group] / 10_000).toBeLessThanOrEqual(0.52);
    }
  });

  it("always gives the same visitor the same group", () => {
    for (const id of seededUuids(10_000, 7)) {
      const group = assignPriceGroup(id);
      expect(assignPriceGroup(id)).toBe(group);
      expect(assignPriceGroup(id.toUpperCase())).toBe(group);
      expect(assignPriceGroup(` ${id} `)).toBe(group);
    }
  });

  it("is stable across releases for a known id", () => {
    // Pinned: if this changes, every stored visitor's group no longer matches
    // the function. Only change it with a new experiment salt.
    expect(assignPriceGroup("11111111-1111-4111-8111-111111111111")).toMatchInlineSnapshot(`"B"`);
  });

  it("maps group A to R99 and group B to R149", () => {
    expect(PRICE_CENTS_BY_GROUP).toEqual({ A: 9_900, B: 14_900 });
    expect(priceCentsFor("A")).toBe(9_900);
    expect(priceCentsFor("B")).toBe(14_900);
    expect(Object.keys(PRICE_CENTS_BY_GROUP).sort()).toEqual([...PRICE_GROUPS].sort());
    expect(Object.isFrozen(PRICE_CENTS_BY_GROUP)).toBe(true);
  });
});
