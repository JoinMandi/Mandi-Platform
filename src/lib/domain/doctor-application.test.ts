import { describe, expect, it } from "vitest";
import { helpAddress, isAllowedOrigin, saveFailedMessage } from "./doctor-application";

describe("doctor application help message", () => {
  it("falls back to dev@ when the address is unset or not one plain address", () => {
    for (const value of [undefined, null, "", "  ", "Mandi <help@joinmandi.com>", "a@b.co, c@d.co"]) {
      expect(helpAddress(value)).toBe("dev@joinmandi.com");
    }
    expect(helpAddress(" doctors@joinmandi.com ")).toBe("doctors@joinmandi.com");
  });

  it("tells her what to do", () => {
    expect(saveFailedMessage("dev@joinmandi.com")).toBe(
      "We couldn't save this just now. Please try again, or email us at dev@joinmandi.com.",
    );
  });

  it("allows joinmandi.com and www.joinmandi.com exactly", () => {
    expect(isAllowedOrigin("https://joinmandi.com")).toBe(true);
    expect(isAllowedOrigin("https://www.joinmandi.com")).toBe(true);
    for (const origin of ["https://joinmandi.com/", "http://www.joinmandi.com", "https://evil.joinmandi.com", null]) {
      expect(isAllowedOrigin(origin)).toBe(false);
    }
  });
});
