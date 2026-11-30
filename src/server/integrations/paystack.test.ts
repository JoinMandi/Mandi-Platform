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

import { buildInitializeBody } from "@/lib/domain/payment";
import {
  getPaystackConfig,
  initializeTransaction,
  PaystackError,
  resetPaystackCache,
} from "./paystack";

const CONFIG = { secretKey: "sk_test_abc123", planCode: "PLN_abc" };
const BODY = buildInitializeBody({
  visitorId: "3f2b8c1e-9a4d-4e5f-8b7a-1c2d3e4f5a6b",
  planCode: "PLN_abc",
  origin: "https://staging.joinmandi.co.za",
});

function reply(status: number, json: unknown) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify(json), { status }),
  );
}

beforeEach(() => {
  resetPaystackCache();
  h.send.mockReset();
  h.send.mockImplementation(async () => ({ SecretString: h.secretString }));
  vi.stubEnv("PAYSTACK_SECRET_KEY", "");
  vi.stubEnv("PAYSTACK_PLAN_CODE", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("getPaystackConfig", () => {
  it("reads the key and plan code from Secrets Manager, and caches them", async () => {
    h.secretString = JSON.stringify({ secret_key: "sk_test_abc123", plan_code: "PLN_abc" });
    expect(await getPaystackConfig()).toEqual(CONFIG);
    await getPaystackConfig();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].input).toEqual({ SecretId: "mandi/staging/paystack" });
  });

  it("refuses a live key", async () => {
    h.secretString = JSON.stringify({ secret_key: "sk_live_abc123", plan_code: "PLN_abc" });
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "not_test_key" });
  });

  it("refuses a missing plan code and a secret that is not JSON", async () => {
    h.secretString = JSON.stringify({ secret_key: "sk_test_abc123" });
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "bad_plan_code" });
    h.secretString = "sk_test_abc123";
    await expect(getPaystackConfig()).rejects.toMatchObject({ code: "secret_not_json" });
  });

  it("uses local variables when set, still test keys only", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_local1");
    vi.stubEnv("PAYSTACK_PLAN_CODE", "PLN_local");
    expect(await getPaystackConfig()).toEqual({ secretKey: "sk_test_local1", planCode: "PLN_local" });
    expect(h.send).not.toHaveBeenCalled();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_local1");
    await expect(getPaystackConfig()).rejects.toBeInstanceOf(PaystackError);
  });
});

describe("initializeTransaction", () => {
  it("posts the body with the test key and returns the hosted checkout URL", async () => {
    const fetchImpl = reply(200, {
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/abc", reference: "r1" },
    });
    expect(await initializeTransaction(CONFIG, BODY, fetchImpl)).toBe("https://checkout.paystack.com/abc");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk_test_abc123");
    expect(JSON.parse(init?.body as string)).toEqual(BODY);
  });

  it("refuses a URL that is not Paystack's checkout", async () => {
    const fetchImpl = reply(200, { status: true, data: { authorization_url: "https://evil.example/x" } });
    await expect(initializeTransaction(CONFIG, BODY, fetchImpl)).rejects.toMatchObject({ code: "bad_response" });
  });

  it("reports an HTTP error by status only, never Paystack's message", async () => {
    const fetchImpl = reply(400, { status: false, message: "Invalid key sk_test_abc123" });
    const error = await initializeTransaction(CONFIG, BODY, fetchImpl).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "http_400" });
    expect((error as Error).message).not.toContain("sk_test");
  });

  it("reports a network failure", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(initializeTransaction(CONFIG, BODY, fetchImpl)).rejects.toMatchObject({ code: "network" });
  });
});
