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

import { getMakeWebhookUrl, isMakeWebhookUrl, MakeAlerts, resetMakeAlertsCache } from "./make-alerts";

const URL_OK = "https://hook.eu1.make.com/abc123XYZ";

beforeEach(() => {
  resetMakeAlertsCache();
  h.send.mockReset();
  h.send.mockImplementation(async () => ({ SecretString: h.secretString }));
  vi.stubEnv("MAKE_ALERTS_WEBHOOK_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("isMakeWebhookUrl", () => {
  it.each([URL_OK, "https://hook.us2.make.com/Z9"])("accepts %s", (u) => {
    expect(isMakeWebhookUrl(u)).toBe(true);
  });

  it.each([
    "http://hook.eu1.make.com/abc",
    "https://hook.eu1.make.com.evil.test/abc",
    "https://evil.test/abc",
    "https://hook.eu1.make.com/",
    "https://hook.eu1.make.com/abc?x=1",
    "https://hook.eu1.make.com:8443/abc",
    "https://user:pw@hook.eu1.make.com/abc",
    "not a url",
    undefined,
  ])("refuses %j", (u) => {
    expect(isMakeWebhookUrl(u)).toBe(false);
  });
});

describe("getMakeWebhookUrl", () => {
  it("reads the URL from Secrets Manager and caches it", async () => {
    h.secretString = `${URL_OK}\n`;
    expect(await getMakeWebhookUrl()).toBe(URL_OK);
    expect(await getMakeWebhookUrl()).toBe(URL_OK);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].input).toEqual({ SecretId: "mandi/staging/make-alerts" });
  });

  it("prefers MAKE_ALERTS_WEBHOOK_URL locally", async () => {
    vi.stubEnv("MAKE_ALERTS_WEBHOOK_URL", URL_OK);
    expect(await getMakeWebhookUrl()).toBe(URL_OK);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("refuses a secret that is not a Make webhook URL", async () => {
    h.secretString = "https://evil.test/abc";
    await expect(getMakeWebhookUrl()).rejects.toThrow("bad_webhook_url");
  });
});

describe("MakeAlerts.post", () => {
  it("POSTs the text as JSON to the webhook, with no redirects", async () => {
    const fetchImpl = vi.fn(async () => new Response("Accepted", { status: 200 }));
    const result = await new MakeAlerts(async () => URL_OK, fetchImpl).post({ text: "Payment received, P-0001" });
    expect(result).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(URL_OK);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(JSON.parse(init.body as string)).toEqual({ text: "Payment received, P-0001" });
  });

  it("returns the status code only when Make refuses", async () => {
    const fetchImpl = vi.fn(async () => new Response("Scenario not found", { status: 410 }));
    expect(await new MakeAlerts(async () => URL_OK, fetchImpl).post({ text: "x" })).toEqual({
      ok: false,
      code: "http_410",
    });
  });

  it("returns a code, not the error, when the network fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError(`fetch failed ${URL_OK}`);
    });
    expect(await new MakeAlerts(async () => URL_OK, fetchImpl).post({ text: "x" })).toEqual({
      ok: false,
      code: "network",
    });
  });

  it("sends nothing without a webhook URL", async () => {
    const fetchImpl = vi.fn();
    const result = await new MakeAlerts(async () => {
      throw new Error("bad_webhook_url");
    }, fetchImpl).post({ text: "x" });
    expect(result).toEqual({ ok: false, code: "no_webhook_url" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
