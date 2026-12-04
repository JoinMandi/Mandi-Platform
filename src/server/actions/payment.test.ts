import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";
const REF = `mandi-${VID}`;

type Outcome = { kind: "redirect"; url: string } | { kind: "paid" } | { kind: "error"; code: string };

const h = vi.hoisted(() => ({
  visitor: null as { visitor_id: string; price_group: "A" | "B" } | null,
  beginCheckout: vi.fn(async (..._args: unknown[]): Promise<Outcome> => ({ kind: "redirect", url: "https://checkout.paystack.com/abc" })),
  retryCheckout: vi.fn(async (..._args: unknown[]): Promise<Outcome> => ({ kind: "redirect", url: "https://checkout.paystack.com/def" })),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/visitor", () => ({ currentVisitor: async () => h.visitor }));
vi.mock("@/server/payments", () => ({ beginCheckout: h.beginCheckout, retryCheckout: h.retryCheckout }));

import { retryPayment, startPayment } from "./payment";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function run(p: Promise<unknown>): Promise<{ state?: unknown; redirect?: string }> {
  try {
    return { state: await p };
  } catch (error) {
    const path = (error as { path?: string }).path;
    if (path) return { redirect: path };
    throw error;
  }
}

beforeEach(() => {
  h.visitor = { visitor_id: VID, price_group: "A" };
  h.beginCheckout.mockClear();
  h.retryCheckout.mockClear();
  vi.stubEnv("PAYSTACK_POC_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("startPayment (Join Mandi)", () => {
  it("does nothing while the flag is off or unset", async () => {
    for (const flag of ["", "false", "TRUE"]) {
      vi.stubEnv("PAYSTACK_POC_ENABLED", flag);
      expect(await run(startPayment({}, form({ email: "her@example.test" })))).toEqual({ state: { error: "off" } });
    }
    expect(h.beginCheckout).not.toHaveBeenCalled();
  });

  it("asks for a real email first", async () => {
    expect(await run(startPayment({}, form({ email: "nope" })))).toEqual({ state: { error: "email" } });
    expect(await run(startPayment({}, form({})))).toEqual({ state: { error: "email" } });
    expect(h.beginCheckout).not.toHaveBeenCalled();
  });

  it("needs her pilot visitor id", async () => {
    h.visitor = null;
    expect(await run(startPayment({}, form({ email: "her@example.test" })))).toEqual({ state: { error: "visitor" } });
  });

  it("sends her email (normalised) to the checkout and her to Paystack", async () => {
    expect(await run(startPayment({}, form({ email: " Her@Example.test " })))).toEqual({
      redirect: "https://checkout.paystack.com/abc",
    });
    expect(h.beginCheckout).toHaveBeenCalledWith(h.visitor, "her@example.test");
  });

  it("never redirects anywhere but Paystack's checkout", async () => {
    h.beginCheckout.mockResolvedValueOnce({ kind: "redirect", url: "https://evil.example/x" });
    expect(await run(startPayment({}, form({ email: "her@example.test" })))).toEqual({ state: { error: "failed" } });
  });

  it("already paid: on to the success screen; an error: a neutral message", async () => {
    h.beginCheckout.mockResolvedValueOnce({ kind: "paid" });
    expect(await run(startPayment({}, form({ email: "her@example.test" })))).toEqual({ redirect: "/join/success" });
    h.beginCheckout.mockResolvedValueOnce({ kind: "error", code: "http_401" });
    expect(await run(startPayment({}, form({ email: "her@example.test" })))).toEqual({ state: { error: "failed" } });
  });

  it("Paystack refusing her email (http_400): asks her to check the address", async () => {
    h.beginCheckout.mockResolvedValueOnce({ kind: "error", code: "http_400" });
    expect(await run(startPayment({}, form({ email: "her@fake-domain.test" })))).toEqual({
      state: { error: "emailRejected" },
    });
  });
});

describe("retryPayment (Try another card / the same card again)", () => {
  it("starts a new attempt from the failed attempt's reference", async () => {
    expect(await run(retryPayment({}, form({ reference: REF })))).toEqual({ redirect: "https://checkout.paystack.com/def" });
    expect(h.retryCheckout).toHaveBeenCalledWith(h.visitor, REF);
  });

  it("without a reference, back to the paywall; off or no visitor, nothing", async () => {
    expect(await run(retryPayment({}, form({})))).toEqual({ redirect: "/join" });
    h.visitor = null;
    expect(await run(retryPayment({}, form({ reference: REF })))).toEqual({ state: { error: "visitor" } });
    vi.stubEnv("PAYSTACK_POC_ENABLED", "false");
    expect(await run(retryPayment({}, form({ reference: REF })))).toEqual({ state: { error: "off" } });
    expect(h.retryCheckout).not.toHaveBeenCalled();
  });

  it("an http_400 on retry stays the neutral message: there is no email field there", async () => {
    h.retryCheckout.mockResolvedValueOnce({ kind: "error", code: "http_400" });
    expect(await run(retryPayment({}, form({ reference: REF })))).toEqual({ state: { error: "failed" } });
  });
});
