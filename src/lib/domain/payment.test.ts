import { describe, expect, it } from "vitest";
import { JOURNEY_STEPS, type JourneyStep } from "./journey";
import {
  buildCheckout,
  hasPaid,
  isPaymentReference,
  isPaystackCheckoutUrl,
  isPlanCode,
  isTestSecretKey,
  normalisePayerEmail,
  paymentReference,
  paystackPocOn,
  planFor,
  randsFromCents,
  readSummary,
  returnView,
  stepForOutcome,
  stepsBeforeCheckout,
} from "./payment";

const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";

describe("flags and keys", () => {
  it("is on only for exactly 'true'", () => {
    expect(paystackPocOn("true")).toBe(true);
    for (const v of [undefined, "", "false", "TRUE", "1", " true"]) expect(paystackPocOn(v)).toBe(false);
  });

  it("accepts a test key only", () => {
    expect(isTestSecretKey("sk_test_abc123")).toBe(true);
    for (const v of ["sk_live_abc123", "pk_test_abc123", "sk_test_", "", undefined, 42]) {
      expect(isTestSecretKey(v)).toBe(false);
    }
  });

  it("accepts PLN_ plan codes only", () => {
    expect(isPlanCode("PLN_gx2wn530m0i3w3m")).toBe(true);
    for (const v of ["PLN_", "pln_abc", "abc", null]) expect(isPlanCode(v)).toBe(false);
  });
});

describe("plan and price by group", () => {
  it("picks her group's plan, and her group's price: A R99, B R149", () => {
    const plans = { A: "PLN_a", B: "PLN_b" };
    expect(planFor("A", plans)).toBe("PLN_a");
    expect(planFor("B", plans)).toBe("PLN_b");
    const base = { reference: "mandi-x", email: "her@example.test", visitorId: VID, origin: "https://s.example/" };
    expect(buildCheckout({ ...base, group: "A" }).amountCents).toBe(9_900);
    expect(buildCheckout({ ...base, group: "B" }).amountCents).toBe(14_900);
  });

  it("sends her back to /join/success, and to the paywall if she cancels", () => {
    const c = buildCheckout({ reference: "mandi-x", email: "her@example.test", visitorId: VID.toUpperCase(), group: "A", origin: "https://s.example/" });
    expect(c).toMatchObject({
      visitorId: VID,
      callbackUrl: "https://s.example/join/success",
      cancelUrl: "https://s.example/join",
    });
  });

  it("shows whole rands", () => {
    expect(randsFromCents(9_900)).toBe("99");
    expect(randsFromCents(14_950)).toBe("149.50");
  });
});

describe("normalisePayerEmail", () => {
  it("trims and lower-cases a plausible address", () => {
    expect(normalisePayerEmail("  Her.Name+x@Example.co.za ")).toBe("her.name+x@example.co.za");
  });

  it("refuses anything else", () => {
    for (const v of ["", "her", "her@", "@example.com", "her@example", "a b@example.com", "<her@example.com>", null, 3]) {
      expect(normalisePayerEmail(v)).toBeNull();
    }
  });
});

describe("references", () => {
  it("are mandi-<uuid>", () => {
    const ref = paymentReference(VID.toUpperCase());
    expect(ref).toBe(`mandi-${VID}`);
    expect(isPaymentReference(ref)).toBe(true);
    for (const v of ["mandi-x", VID, "T123", "", null]) expect(isPaymentReference(v)).toBe(false);
  });
});

describe("isPaystackCheckoutUrl", () => {
  it("allows only Paystack's hosted checkout over HTTPS", () => {
    expect(isPaystackCheckoutUrl("https://checkout.paystack.com/0peioxfhpn")).toBe(true);
    for (const v of [
      "http://checkout.paystack.com/x",
      "https://checkout.paystack.com.evil.example/x",
      "https://evil.example/checkout.paystack.com",
      "https://user@checkout.paystack.com/x",
      "javascript:alert(1)",
      "/join/success",
      null,
    ]) {
      expect(isPaystackCheckoutUrl(v)).toBe(false);
    }
  });
});

describe("webhook outcomes", () => {
  it("reads a stored summary back, dropping anything malformed", () => {
    expect(readSummary({ outcome: "paid", reference: "r", visitorId: VID, amountCents: 9900, status: "success", plan: "PLN_a" }))
      .toEqual({ outcome: "paid", reference: "r", visitorId: VID, amountCents: 9900, status: "success", plan: "PLN_a" });
    expect(readSummary({ outcome: "refund", visitorId: "nope", amountCents: "9900" }))
      .toEqual({ outcome: "ignore", reference: null, visitorId: null, amountCents: null, status: null, plan: null });
    expect(readSummary(null).outcome).toBe("ignore");
  });

  it("knows when she has paid", () => {
    const paid = JOURNEY_STEPS.filter(hasPaid);
    expect(paid).toEqual(["paid", "matched", "booked", "attended", "no_show", "checkin_6week", "checkin_4month", "complete", "cancelled"]);
    expect(hasPaid(null)).toBe(false);
  });

  it("paid writes paid; failed writes payment_failed unless she has already paid", () => {
    expect(stepForOutcome("paid", "paywall_seen")).toBe("paid");
    expect(stepForOutcome("failed", "paywall_seen")).toBe("payment_failed");
    expect(stepForOutcome("failed", "paid")).toBeNull();
    expect(stepForOutcome("ignore", "paywall_seen")).toBeNull();
  });

  it("puts her at the paywall before checkout, so the webhook's move is allowed", () => {
    const cases: [JourneyStep | null, ReturnType<typeof stepsBeforeCheckout>][] = [
      [null, ["joined", "paywall_seen"]],
      ["joined", ["paywall_seen"]],
      ["declined", ["paywall_seen"]],
      ["paywall_seen", []],
      ["payment_failed", []],
      ["paid", "paid"],
      ["matched", "paid"],
    ];
    for (const [from, want] of cases) expect(stepsBeforeCheckout(from)).toEqual(want);
  });
});

describe("returnView", () => {
  it("shows success only when her journey says paid", () => {
    expect(returnView({ step: "paid", lookup: null })).toBe("success");
    expect(returnView({ step: "paid", lookup: "failed" })).toBe("success");
    expect(returnView({ step: "paywall_seen", lookup: "success" })).toBe("confirming");
  });

  it("failed, abandoned, pending and nothing", () => {
    expect(returnView({ step: "paywall_seen", lookup: "failed" })).toBe("failed");
    expect(returnView({ step: "paywall_seen", lookup: "abandoned" })).toBe("paywall");
    expect(returnView({ step: "paywall_seen", lookup: "pending" })).toBe("confirming");
    expect(returnView({ step: "paywall_seen", lookup: "unknown" })).toBe("confirming");
    expect(returnView({ step: "payment_failed", lookup: null })).toBe("failed");
    expect(returnView({ step: "paywall_seen", lookup: null })).toBe("paywall");
    expect(returnView({ step: null, lookup: null })).toBe("paywall");
  });
});
