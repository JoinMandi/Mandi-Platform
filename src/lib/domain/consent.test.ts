import { describe, expect, it } from "vitest";
import {
  CONSENT_CODES,
  consentLanguage,
  isConsentCode,
  wordingFor,
  wordingText,
  type ConsentCode,
} from "./consent";

describe("consent wording", () => {
  it("knows C1 to C6", () => {
    expect(CONSENT_CODES).toEqual(["C1", "C2", "C3", "C4", "C5", "C6"]);
    expect(isConsentCode("C4")).toBe(true);
    expect(isConsentCode("C7")).toBe(false);
  });

  it("refuses a code with no registered wording", () => {
    expect(wordingFor("C1").version).toMatch(/^C1-/);
    expect(wordingFor("C6").version).toMatch(/^C6-/);
    expect(wordingFor("C5").version).toMatch(/^C5-/);
    expect(wordingFor("C4").version).toMatch(/^C4-/);
    expect(() => wordingFor("C9" as ConsentCode)).toThrow(/no registered wording/);
  });

  it("falls back to English for unknown languages", () => {
    expect(consentLanguage("zu")).toBe("zu");
    expect(consentLanguage("fr")).toBe("en");
    expect(consentLanguage(null)).toBe("en");
  });

  it("joins the keys in order, falling back per key", () => {
    const wording = { version: "x", keys: ["a.b", "a.c"] };
    const text = wordingText(wording, { a: { b: "hallo" } }, { a: { b: "hello", c: "there" } });
    expect(text).toBe("a.b=hallo\na.c=there");
  });
});
