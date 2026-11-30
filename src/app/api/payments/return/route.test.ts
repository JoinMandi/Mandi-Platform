import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  handle: vi.fn(async (..._args: unknown[]) => "/join/failed?reference=mandi-x"),
  visitor: { visitor_id: "v", price_group: "A" } as unknown,
}));

vi.mock("@/server/payments", () => ({ handlePaymentReturn: h.handle }));
vi.mock("@/server/visitor", () => ({ currentVisitor: async () => h.visitor }));
vi.mock("@/server/email", () => ({ emailContext: () => ({ origin: "https://staging.example" }) }));

import { GET } from "./route";

const get = (query: string) => GET(new Request(`http://internal:3000/api/payments/return${query}`));

beforeEach(() => {
  h.handle.mockClear();
  vi.stubEnv("PAYSTACK_POC_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/payments/return", () => {
  it("passes Paystack's reference (callback) or ours (cancel action) and redirects on the app's origin", async () => {
    const res = await get("?trxref=mandi-a&reference=mandi-a");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://staging.example/join/failed?reference=mandi-x");
    expect(h.handle).toHaveBeenCalledWith(h.visitor, "mandi-a");
    await get("?trxref=mandi-b");
    expect(h.handle).toHaveBeenLastCalledWith(h.visitor, "mandi-b");
  });

  it("does nothing while the flag is off", async () => {
    vi.stubEnv("PAYSTACK_POC_ENABLED", "false");
    const res = await get("?reference=mandi-a");
    expect(res.headers.get("location")).toBe("https://staging.example/join");
    expect(h.handle).not.toHaveBeenCalled();
  });
});
