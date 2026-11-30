import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";

const h = vi.hoisted(() => ({
  visitor: null as { visitor_id: string } | null,
  getPaystackConfig: vi.fn(async () => ({ secretKey: "sk_test_abc", planCode: "PLN_abc" })),
  initializeTransaction: vi.fn(async (..._args: unknown[]) => "https://checkout.paystack.com/abc"),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/visitor", () => ({ currentVisitor: async () => h.visitor }));
vi.mock("@/server/email", () => ({
  emailContext: () => ({ origin: "https://staging.joinmandi.co.za" }),
}));
vi.mock("@/server/integrations/paystack", async () => {
  const actual = await vi.importActual<typeof import("@/server/integrations/paystack")>(
    "@/server/integrations/paystack",
  );
  return {
    PaystackError: actual.PaystackError,
    getPaystackConfig: h.getPaystackConfig,
    initializeTransaction: h.initializeTransaction,
  };
});

import { PaystackError } from "@/server/integrations/paystack";
import { startPaystackSubscription } from "./payment";

async function run(): Promise<{ state?: unknown; redirect?: string }> {
  try {
    return { state: await startPaystackSubscription({}, new FormData()) };
  } catch (error) {
    const path = (error as { path?: string }).path;
    if (path) return { redirect: path };
    throw error;
  }
}

beforeEach(() => {
  h.visitor = { visitor_id: VID };
  h.getPaystackConfig.mockClear();
  h.initializeTransaction.mockClear();
  h.initializeTransaction.mockResolvedValue("https://checkout.paystack.com/abc");
  vi.stubEnv("PAYSTACK_POC_ENABLED", "true");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("startPaystackSubscription", () => {
  it("does nothing while the flag is off or unset", async () => {
    for (const flag of ["", "false", "TRUE"]) {
      vi.stubEnv("PAYSTACK_POC_ENABLED", flag);
      expect(await run()).toEqual({ state: { error: "off" } });
    }
    expect(h.getPaystackConfig).not.toHaveBeenCalled();
    expect(h.initializeTransaction).not.toHaveBeenCalled();
  });

  it("needs her pilot visitor id", async () => {
    h.visitor = null;
    expect(await run()).toEqual({ state: { error: "visitor" } });
    expect(h.initializeTransaction).not.toHaveBeenCalled();
  });

  it("starts the subscription with her visitor id and sends her to Paystack", async () => {
    expect(await run()).toEqual({ redirect: "https://checkout.paystack.com/abc" });
    const [config, body] = h.initializeTransaction.mock.calls[0];
    expect(config).toEqual({ secretKey: "sk_test_abc", planCode: "PLN_abc" });
    expect(body).toMatchObject({
      plan: "PLN_abc",
      channels: ["card"],
      callback_url: "https://staging.joinmandi.co.za/join/success",
      metadata: { pilot_visitor_id: VID },
    });
  });

  it("shows a neutral error and logs only a code when Paystack fails", async () => {
    h.initializeTransaction.mockRejectedValue(new PaystackError("http_401"));
    expect(await run()).toEqual({ state: { error: "failed" } });
    expect(console.error).toHaveBeenCalledWith("[paystack] initialize failed: http_401");
  });

  it("shows the same error when the secret can't be read", async () => {
    h.getPaystackConfig.mockRejectedValueOnce(new PaystackError("not_test_key"));
    expect(await run()).toEqual({ state: { error: "failed" } });
    expect(h.initializeTransaction).not.toHaveBeenCalled();
  });
});
