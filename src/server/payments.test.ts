import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentLookup, PaymentProvider } from "@/server/integrations/payment-provider";

const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";
const OTHER = "0a0b0c0d-1111-4222-8333-444455556666";
const REF = `mandi-${VID}`;

const h = vi.hoisted(() => ({
  step: "payment_failed" as string | null,
  recorded: [] as string[],
}));

vi.mock("@/server/journey-events", () => ({
  currentJourneyStep: async () => h.step,
  recordJoined: async () => h.recorded.push("joined"),
  recordJourneyStep: async (_v: unknown, step: string) => {
    h.recorded.push(step);
    return { recorded: true };
  },
}));
vi.mock("@/server/email", () => ({
  emailContext: () => ({ origin: "https://staging.joinmandi.co.za" }),
  queueEmail: vi.fn(),
  dispatchEmails: vi.fn(),
}));

import { paymentAlertAddress, retryCheckout } from "./payments";

const visitor = { visitor_id: VID, price_group: "A" as const };

function fakeProvider(found: Partial<PaymentLookup>) {
  const startCheckout = vi.fn(async (..._args: unknown[]) => "https://checkout.paystack.com/retry");
  const provider: PaymentProvider = {
    name: "paystack",
    startCheckout,
    lookup: async (reference) => ({ reference, status: "failed", visitorId: VID, email: "her@example.test", amountCents: 9900, ...found }),
    verifyWebhook: async () => false,
    parseWebhook: () => null,
    manageLink: async () => "https://paystack.com/manage/subscriptions/x",
    nextPayment: async () => null,
  };
  return { provider, startCheckout };
}

beforeEach(() => {
  h.step = "payment_failed";
  h.recorded = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("retryCheckout", () => {
  it("starts a new attempt with the email from her failed attempt, adding no journey step", async () => {
    const { provider, startCheckout } = fakeProvider({});
    expect(await retryCheckout(visitor, REF, { provider })).toEqual({ kind: "redirect", url: "https://checkout.paystack.com/retry" });
    const request = startCheckout.mock.calls[0][0] as { email: string; reference: string; amountCents: number };
    expect(request.email).toBe("her@example.test");
    expect(request.reference).not.toBe(REF);
    expect(request.amountCents).toBe(9900);
    expect(h.recorded).toEqual([]);
  });

  it("refuses a reference that isn't ours, isn't hers, or has no email", async () => {
    expect(await retryCheckout(visitor, "T12345", { provider: fakeProvider({}).provider })).toEqual({ kind: "error", code: "bad_reference" });
    expect(await retryCheckout(visitor, REF, { provider: fakeProvider({ visitorId: OTHER }).provider })).toEqual({ kind: "error", code: "not_hers" });
    expect(await retryCheckout(visitor, REF, { provider: fakeProvider({ email: null }).provider })).toEqual({ kind: "error", code: "no_email" });
  });

  it("already paid: no new checkout", async () => {
    h.step = "paid";
    const { provider, startCheckout } = fakeProvider({ status: "success" });
    expect(await retryCheckout(visitor, REF, { provider })).toEqual({ kind: "paid" });
    expect(startCheckout).not.toHaveBeenCalled();
  });
});

describe("paymentAlertAddress", () => {
  it("is PAYMENT_ALERT_TO when it is one plain address, otherwise dev@joinmandi.com", () => {
    expect(paymentAlertAddress(" busi@example.test ")).toBe("busi@example.test");
    expect(paymentAlertAddress("Busi <busi@example.test>")).toBe("dev@joinmandi.com");
    expect(paymentAlertAddress("")).toBe("dev@joinmandi.com");
    expect(paymentAlertAddress(undefined)).toBe("dev@joinmandi.com");
  });
});
