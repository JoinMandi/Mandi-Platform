import { describe, expect, it } from "vitest";
import {
  buildInitializeBody,
  isPaystackCheckoutUrl,
  isPlanCode,
  isTestSecretKey,
  paystackPocOn,
  pilotPaystackEmail,
} from "./payment";

const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";

describe("paystackPocOn", () => {
  it("is on only for exactly 'true'", () => {
    expect(paystackPocOn("true")).toBe(true);
    for (const v of [undefined, "", "false", "TRUE", "1", "yes", " true"]) {
      expect(paystackPocOn(v)).toBe(false);
    }
  });
});

describe("isTestSecretKey", () => {
  it("accepts a test key only", () => {
    expect(isTestSecretKey("sk_test_abc123")).toBe(true);
    for (const v of ["sk_live_abc123", "pk_test_abc123", "sk_test_", "", undefined, 42, "sk_test_abc 123"]) {
      expect(isTestSecretKey(v)).toBe(false);
    }
  });
});

describe("isPlanCode", () => {
  it("accepts PLN_ codes only", () => {
    expect(isPlanCode("PLN_gx2wn530m0i3w3m")).toBe(true);
    for (const v of ["PLN_", "pln_abc", "abc", "", null]) expect(isPlanCode(v)).toBe(false);
  });
});

describe("pilotPaystackEmail", () => {
  it("is pseudonymous: built only from her visitor id", () => {
    expect(pilotPaystackEmail(` ${VID.toUpperCase()} `)).toBe(`visitor-${VID}@pilot.joinmandi.com`);
  });
});

describe("buildInitializeBody", () => {
  it("is card only, on the plan, with her visitor id in the metadata, back to /join/success", () => {
    expect(
      buildInitializeBody({ visitorId: VID, planCode: "PLN_abc", origin: "https://staging.joinmandi.co.za/" }),
    ).toEqual({
      email: `visitor-${VID}@pilot.joinmandi.com`,
      amount: 14_900,
      currency: "ZAR",
      plan: "PLN_abc",
      channels: ["card"],
      callback_url: "https://staging.joinmandi.co.za/join/success",
      metadata: { pilot_visitor_id: VID },
    });
  });
});

describe("isPaystackCheckoutUrl", () => {
  it("allows only Paystack's hosted checkout over HTTPS", () => {
    expect(isPaystackCheckoutUrl("https://checkout.paystack.com/0peioxfhpn")).toBe(true);
    for (const v of [
      "http://checkout.paystack.com/x",
      "https://checkout.paystack.com.evil.example/x",
      "https://evil.example/checkout.paystack.com",
      "javascript:alert(1)",
      "/join/success",
      "",
      null,
    ]) {
      expect(isPaystackCheckoutUrl(v)).toBe(false);
    }
  });
});
