import { describe, expect, it } from "vitest";
import { canDecline, defaultJoinLanguage, isDeclineReason, isJoinLanguage } from "./paywall";

describe("language check before the paywall", () => {
  it("keeps Afrikaans; every other language starts on English", () => {
    expect(defaultJoinLanguage("af")).toBe("af");
    expect(defaultJoinLanguage("af-ZA")).toBe("af");
    expect(defaultJoinLanguage("en")).toBe("en");
    expect(defaultJoinLanguage("zu")).toBe("en");
    expect(defaultJoinLanguage("xh")).toBe("en");
    expect(defaultJoinLanguage(null)).toBe("en");
  });

  it("only English and Afrikaans can be chosen", () => {
    expect(isJoinLanguage("en")).toBe(true);
    expect(isJoinLanguage("af")).toBe(true);
    expect(isJoinLanguage("zu")).toBe(false);
    expect(isJoinLanguage("xh")).toBe(false);
  });
});

describe("Not now", () => {
  it("takes one of four reason codes, never free text", () => {
    for (const r of ["price", "has_doctor", "try_own", "not_sure_help", "cant_afford_fee", "other"]) {
      expect(isDeclineReason(r)).toBe(true);
    }
    expect(isDeclineReason("too_expensive")).toBe(false);
    expect(isDeclineReason("It costs too much for me")).toBe(false);
    expect(isDeclineReason(null)).toBe(false);
  });

  it("declines only from the paywall or after a failed payment", () => {
    expect(canDecline("paywall_seen")).toBe(true);
    expect(canDecline("payment_failed")).toBe(true);
    expect(canDecline("joined")).toBe(false);
    expect(canDecline("declined")).toBe(false);
    expect(canDecline("paid")).toBe(false);
    expect(canDecline(null)).toBe(false);
  });
});
