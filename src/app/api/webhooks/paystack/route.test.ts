import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "sk_test_route123";

const h = vi.hoisted(() => ({
  insert: vi.fn(async (..._args: unknown[]): Promise<number | null> => 7),
  process: vi.fn(async (..._args: unknown[]) => "paid"),
}));

vi.mock("@/server/db/withUser", () => ({
  withService: (fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/payment-inbox", () => ({
  insertInboxEvent: h.insert,
  claimInboxEvent: vi.fn(),
  markInboxProcessed: vi.fn(),
  releaseInboxEvent: vi.fn(),
  unprocessedInboxIds: vi.fn(),
}));

import * as payments from "@/server/payments";
import { POST } from "./route";

const body = JSON.stringify({
  event: "charge.success",
  data: { id: 1, domain: "test", status: "success", reference: "mandi-x", amount: 9900, customer: { email: "her@example.test" } },
});

function request(raw: string, signature?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (signature) headers["x-paystack-signature"] = signature;
  return new Request("https://staging.example/api/webhooks/paystack", { method: "POST", body: raw, headers });
}

const sign = (raw: string, key = KEY) => createHmac("sha512", key).update(raw).digest("hex");

beforeEach(() => {
  vi.stubEnv("PAYSTACK_SECRET_KEY", KEY);
  vi.stubEnv("PAYSTACK_PLAN_A", "PLN_a");
  vi.stubEnv("PAYSTACK_PLAN_B", "PLN_b");
  h.insert.mockClear();
  h.insert.mockResolvedValue(7);
  vi.spyOn(payments, "processInboxEvent").mockImplementation(h.process);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/webhooks/paystack", () => {
  it("3.2: a wrong signature is a 401 and stores nothing", async () => {
    for (const sig of [undefined, "00", sign(body, "sk_test_other"), sign(`${body} `)]) {
      const res = await POST(request(body, sig));
      expect(res.status).toBe(401);
    }
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("stores a signed event and answers 200 without waiting for processing", async () => {
    const res = await POST(request(body, sign(body)));
    expect(res.status).toBe(200);
    expect(h.insert).toHaveBeenCalledTimes(1);
    const stored = h.insert.mock.calls[0][1] as Record<string, unknown>;
    expect(stored).toMatchObject({ provider: "paystack", event_id: "charge.success:1", event_type: "charge.success" });
    expect(JSON.stringify(stored)).not.toContain("her@example.test");
  });

  it("a replay is answered 200 and stores nothing new", async () => {
    h.insert.mockResolvedValueOnce(null);
    const res = await POST(request(body, sign(body)));
    expect(res.status).toBe(200);
  });

  it("answers 500 when the inbox can't be written, so Paystack sends it again", async () => {
    h.insert.mockRejectedValueOnce(new Error("db down"));
    const res = await POST(request(body, sign(body)));
    expect(res.status).toBe(500);
  });

  it("refuses an oversized body before reading it", async () => {
    const big = "x".repeat(70 * 1024);
    const res = await POST(request(big, sign(big)));
    expect(res.status).toBe(413);
    expect(h.insert).not.toHaveBeenCalled();
  });
});
