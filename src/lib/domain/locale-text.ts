/**
 * Reading strings from a locale tree (public/locales/{lang}/common.json)
 * outside React: the results PDF is built on the server. Pure, no I/O.
 * Missing keys fall back to the fallback tree, as i18next does; `{{name}}`
 * is filled from `vars`.
 */

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** One dot-path key from a locale tree; empty string when missing or not a string. */
export function lookupKey(tree: unknown, key: string): string {
  let node: unknown = tree;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return "";
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : "";
}

export function translator(locale: unknown, fallback: unknown): Translate {
  return (key, vars = {}) => {
    const text = lookupKey(locale, key) || lookupKey(fallback, key) || key;
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  };
}
