import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const LOCALES = join(process.cwd(), "public/locales");
const langs = readdirSync(LOCALES, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

function strings(node: unknown, path: string, out: [string, string][]): [string, string][] {
  if (typeof node === "string") out.push([path, node]);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) strings(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}

describe("locale copy", () => {
  it.each(langs)("%s has no em dash in any string", (lang) => {
    const json = JSON.parse(readFileSync(join(LOCALES, lang, "common.json"), "utf8"));
    const offenders = strings(json, "", []).filter(([, s]) => s.includes("—")).map(([k]) => k);
    expect(offenders).toEqual([]);
  });
});
