import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  secretString: undefined as string | undefined,
  send: vi.fn(),
}));

vi.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: class {
    send = h.send;
  },
  GetSecretValueCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

import { buildCheckout } from "@/lib/domain/payment";
import { getPaystackConfig, PaystackProvider, resetPaystackCache } from "./paystack";
import { PeachProvider } from "./peach";
import { PaymentProviderError } from "./payment-provider";
import { getPaymentProvider, providerName } from "./payments";

const KEY = "sk_test_abc123";
const CONFIG = { secretKey: KEY, plans: { A: "PLN_a", B: "PLN_b" } };
const VID = "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b";
const CHECKOUT = buildCheckout({
  reference: `mandi-${VID}`,
  email: "her@example.test",
  visitorId: VID,
  group: "A",
  origin: "https://staging.joinmandi.co.za",
});

function reply(status: number, json: unknown) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify(json), { status }),
  );
}

function provider(fetchImpl: typeof fetch = reply(500, {})) {
  return new PaystackProvider(async () => CONFIG, fetchImpl);
}

const sign = (body: string, key = KEY) => createHmac("sha512", key).update(body).digest("hex");

beforeEach(() => {
  resetPaystackCache();
  h.send.mockReset();
  h.send.mockImplementation(async () => ({ SecretString: h.secretString }));
  vi.stubEnv("PAYSTACK_SECRET_KEY", "");
  vi.stubEnv("PAYSTACK_PLAN_A", "");
  vi.stubEnv("PAYSTACK_PLAN_B", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("getPaystackConfig", () => {
  it("reads the key and both plans from Secrets Manager, and caches them", async () => {
    h.secretString = JSON.stringify({ secret_key: KEY, plan_codes: { A: "PLN_a", B: "PLN_b" } });
    expect(await getPaystackConfig()).toEqual(CONFIG);
    await getPaystackConfig();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].input).toEqual({ SecretId: "mandi/staging/paystack" });
  });

  it("refuses a live key, a missing plan, and a secret that isn't JSON", async () => {
    h.secretString = JSON.stringify({ secret_key: "sk_live_abc", plan_codes: { A: "PLN_a", B: "PLN_b" } });
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "not_test_key" });
    h.secretString = JSON.stringify({ secret_key: KEY, plan_codes: { A: "PLN_a" } });
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "bad_plan_code" });
    h.secretString = KEY;
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "secret_not_json" });
  });

  it("uses local variables when set, still test keys only", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_local1");
    vi.stubEnv("PAYSTACK_PLAN_A", "PLN_la");
    vi.stubEnv("PAYSTACK_PLAN_B", "PLN_lb");
    expect(await getPaystackConfig()).toEqual({ secretKey: "sk_test_local1", plans: { A: "PLN_la", B: "PLN_lb" } });
    expect(h.send).not.toHaveBeenCalled();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_local1");
    await expect(getPaystackConfig()).rejects.toBeInstanceOf(PaymentProviderError);
  });
});

describe("startCheckout", () => {
  it("initialises card only, on her group's plan, with her email, reference, visitor id and cancel page", async () => {
    const fetchImpl = reply(200, { status: true, data: { authorization_url: "https://checkout.paystack.com/abc" } });
    expect(await provider(fetchImpl).startCheckout(CHECKOUT)).toBe("https://checkout.paystack.com/abc");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(init?.body as string)).toEqual({
      email: "her@example.test",
      amount: 9_900,
      currency: "ZAR",
      plan: "PLN_a",
      reference: `mandi-${VID}`,
      channels: ["card"],
      callback_url: "https://staging.joinmandi.co.za/api/payments/return",
      metadata: {
        pilot_visitor_id: VID,
        price_group: "A",
        cancel_action: `https://staging.joinmandi.co.za/api/payments/return?reference=mandi-${VID}`,
      },
    });
  });

  it("refuses a URL that is not Paystack's checkout", async () => {
    const fetchImpl = reply(200, { status: true, data: { authorization_url: "https://evil.example/x" } });
    await expect(provider(fetchImpl).startCheckout(CHECKOUT)).rejects.toMatchObject({ code: "bad_checkout_url" });
  });

  it("reports an HTTP error by status only, never Paystack's message", async () => {
    const fetchImpl = reply(400, { status: false, message: `Invalid key ${KEY}` });
    const error = await provider(fetchImpl).startCheckout(CHECKOUT).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "http_400" });
    expect((error as Error).message).not.toContain("sk_test");
  });

  it("reports a network failure", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(provider(fetchImpl).startCheckout(CHECKOUT)).rejects.toMatchObject({ code: "network" });
  });
});

describe("lookup (verify)", () => {
  it("reads status, visitor id (object or string metadata), email and amount", async () => {
    for (const metadata of [{ pilot_visitor_id: VID }, JSON.stringify({ pilot_visitor_id: VID })]) {
      const fetchImpl = reply(200, {
        status: true,
        data: { domain: "test", status: "success", amount: 9900, metadata, customer: { email: "her@example.test" } },
      });
      expect(await provider(fetchImpl).lookup(`mandi-${VID}`)).toEqual({
        reference: `mandi-${VID}`,
        status: "success",
        visitorId: VID,
        email: "her@example.test",
        amountCents: 9900,
      });
      expect(fetchImpl.mock.calls[0][0]).toBe(`https://api.paystack.co/transaction/verify/mandi-${VID}`);
      expect(fetchImpl.mock.calls[0][1]?.method).toBe("GET");
    }
  });

  it("maps Paystack's statuses, and treats a live transaction as unknown", async () => {
    const cases: [string, string, string][] = [
      ["test", "failed", "failed"],
      ["test", "abandoned", "abandoned"],
      ["test", "ongoing", "pending"],
      ["test", "something", "unknown"],
      ["live", "success", "unknown"],
    ];
    for (const [domain, status, want] of cases) {
      const fetchImpl = reply(200, { status: true, data: { domain, status } });
      expect((await provider(fetchImpl).lookup("mandi-x")).status).toBe(want);
    }
  });
});

describe("lookup: closed after a declined card", () => {
  it("abandoned with failed attempts in its log is a failure; with none, a close without trying", async () => {
    const cases: [unknown, string][] = [
      [{ attempts: 1, errors: 1 }, "failed"],
      [{ attempts: 0, errors: 0 }, "abandoned"],
      [null, "abandoned"],
    ];
    for (const [log, want] of cases) {
      const fetchImpl = reply(200, { status: true, data: { domain: "test", status: "abandoned", log } });
      expect((await provider(fetchImpl).lookup("mandi-x")).status).toBe(want);
    }
  });
});

describe("verifyWebhook", () => {
  const body = JSON.stringify({ event: "charge.success", data: { id: 1 } });

  it("accepts the HMAC-SHA512 of the exact raw body", async () => {
    const headers = new Headers({ "x-paystack-signature": sign(body) });
    expect(await provider().verifyWebhook(body, headers)).toBe(true);
  });

  it("refuses a wrong key, a changed body, a missing or malformed header", async () => {
    const p = provider();
    expect(await p.verifyWebhook(body, new Headers({ "x-paystack-signature": sign(body, "sk_test_other") }))).toBe(false);
    expect(await p.verifyWebhook(`${body} `, new Headers({ "x-paystack-signature": sign(body) }))).toBe(false);
    expect(await p.verifyWebhook(body, new Headers())).toBe(false);
    expect(await p.verifyWebhook(body, new Headers({ "x-paystack-signature": "abc" }))).toBe(false);
  });

  it("refuses everything when the key can't be read", async () => {
    const p = new PaystackProvider(async () => {
      throw new PaymentProviderError("not_test_key");
    });
    expect(await p.verifyWebhook(body, new Headers({ "x-paystack-signature": sign(body) }))).toBe(false);
  });
});

describe("parseWebhook", () => {
  const event = (eventType: string, data: Record<string, unknown>) => JSON.stringify({ event: eventType, data });
  const base = {
    id: 4099260516,
    domain: "test",
    status: "success",
    reference: `mandi-${VID}`,
    amount: 9900,
    metadata: { pilot_visitor_id: VID },
    plan: { plan_code: "PLN_a" },
    customer: { email: "her@example.test" },
    authorization: { last4: "4081", bin: "408408" },
  };

  it("keeps only reference, status, amount, plan and visitor id: never her email or card", () => {
    const parsed = provider().parseWebhook(event("charge.success", base));
    expect(parsed).toEqual({
      eventId: "charge.success:4099260516",
      eventType: "charge.success",
      summary: { outcome: "paid", reference: `mandi-${VID}`, visitorId: VID, amountCents: 9900, status: "success", plan: "PLN_a" },
    });
    expect(JSON.stringify(parsed)).not.toMatch(/her@example|4081|408408/);
  });

  it("charge.failed is a failure; other events and live events change nothing", () => {
    const p = provider();
    expect(p.parseWebhook(event("charge.failed", { ...base, status: "failed" }))?.summary.outcome).toBe("failed");
    expect(p.parseWebhook(event("subscription.create", base))?.summary.outcome).toBe("ignore");
    expect(p.parseWebhook(event("charge.success", { ...base, status: "failed" }))?.summary.outcome).toBe("ignore");
    expect(p.parseWebhook(event("charge.success", { ...base, domain: "live" }))?.summary.outcome).toBe("ignore");
  });

  it("the same event resent has the same id; without a transaction id, a hash of the body", () => {
    const p = provider();
    expect(p.parseWebhook(event("charge.success", base))?.eventId).toBe(p.parseWebhook(event("charge.success", base))?.eventId);
    const { id: _id, ...noId } = base;
    expect(p.parseWebhook(event("charge.success", noId))?.eventId).toMatch(/^charge\.success:[0-9a-f]{64}$/);
  });

  it("returns null for a body that isn't an event", () => {
    const p = provider();
    for (const raw of ["", "not json", "{}", JSON.stringify({ event: "x" }), JSON.stringify({ data: {} })]) {
      expect(p.parseWebhook(raw)).toBeNull();
    }
  });
});

describe("Stage 8a: her subscription (TP64b)", () => {
  const event = (eventType: string, data: Record<string, unknown>) => JSON.stringify({ event: eventType, data });

  it("keeps her customer code from a paid charge, never her email", () => {
    const parsed = provider().parseWebhook(
      event("charge.success", {
        id: 1, domain: "test", status: "success", reference: `mandi-${VID}`, amount: 9900,
        metadata: { pilot_visitor_id: VID }, customer: { email: "her@example.test", customer_code: "CUS_abc123" },
      }),
    );
    expect(parsed?.summary).toMatchObject({ outcome: "paid", visitorId: VID, customerCode: "CUS_abc123" });
    expect(JSON.stringify(parsed)).not.toMatch(/her@example/);
  });

  it("keeps her subscription code and next payment date from subscription.create", () => {
    const parsed = provider().parseWebhook(
      event("subscription.create", {
        domain: "test", status: "active", subscription_code: "SUB_vsyqdmlzble3uii", email_token: "secret-token",
        next_payment_date: "2027-01-14T08:00:00.000Z", customer: { email: "her@example.test", customer_code: "CUS_abc123" },
      }),
    );
    expect(parsed?.summary).toMatchObject({
      outcome: "ignore",
      customerCode: "CUS_abc123",
      subscriptionCode: "SUB_vsyqdmlzble3uii",
      nextPaymentAt: "2027-01-14T08:00:00.000Z",
    });
    expect(JSON.stringify(parsed)).not.toMatch(/her@example|secret-token/);
  });

  it("ignores live events and malformed codes", () => {
    const p = provider();
    const live = p.parseWebhook(event("subscription.create", { domain: "live", subscription_code: "SUB_x", customer: { customer_code: "CUS_a" } }));
    expect(live?.summary.subscriptionCode).toBeUndefined();
    const bad = p.parseWebhook(event("subscription.create", { domain: "test", subscription_code: "x'; drop", customer: { customer_code: "CUS_a" } }));
    expect(bad?.summary.subscriptionCode).toBeUndefined();
  });

  it("asks Paystack for the manage link for her subscription code, and checks it is Paystack's page", async () => {
    const fetchImpl = reply(200, { status: true, data: { link: "https://paystack.com/manage/subscriptions/qlgwhpyq1ts9nsw?subscription_token=abc" } });
    expect(await provider(fetchImpl).manageLink("SUB_vsyqdmlzble3uii")).toBe(
      "https://paystack.com/manage/subscriptions/qlgwhpyq1ts9nsw?subscription_token=abc",
    );
    expect(String(fetchImpl.mock.calls[0][0])).toBe("https://api.paystack.co/subscription/SUB_vsyqdmlzble3uii/manage/link");
    await expect(provider(reply(200, { status: true, data: { link: "https://evil.example/x" } })).manageLink("SUB_a")).rejects.toMatchObject({ code: "bad_manage_url" });
    await expect(provider().manageLink("../x")).rejects.toMatchObject({ code: "bad_subscription_code" });
  });

  it("reads the next payment date of an active test subscription", async () => {
    const active = reply(200, { status: true, data: { domain: "test", status: "active", next_payment_date: "2027-01-14T08:00:00.000Z" } });
    expect(await provider(active).nextPayment("SUB_a")).toBe("2027-01-14T08:00:00.000Z");
    const cancelled = reply(200, { status: true, data: { domain: "test", status: "cancelled", next_payment_date: null } });
    expect(await provider(cancelled).nextPayment("SUB_a")).toBeNull();
  });
});

describe("the port", () => {
  it("picks Paystack unless PAYMENT_PROVIDER says peach", () => {
    expect(providerName(undefined)).toBe("paystack");
    expect(providerName("stripe")).toBe("paystack");
    expect(providerName("peach")).toBe("peach");
    expect(getPaymentProvider("paystack")).toBeInstanceOf(PaystackProvider);
    expect(getPaymentProvider("peach")).toBeInstanceOf(PeachProvider);
  });

  it("the Peach adapter is empty: it refuses everything", async () => {
    const peach = new PeachProvider();
    await expect(peach.startCheckout(CHECKOUT)).rejects.toMatchObject({ code: "not_built" });
    await expect(peach.lookup("mandi-x")).rejects.toMatchObject({ code: "not_built" });
    expect(await peach.verifyWebhook("{}", new Headers())).toBe(false);
    expect(peach.parseWebhook("{}")).toBeNull();
  });
});
