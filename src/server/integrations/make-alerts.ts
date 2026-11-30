/**
 * The Make adapter for the alerts port (Stage 6a). Plain fetch, no SDK.
 * Server only.
 *
 * It POSTs {"text": "..."} to a Make custom webhook; the Make scenario posts
 * that text to Slack #pilot-alerts. The webhook URL is the only credential:
 * anyone holding it can post to the channel, so it is never logged.
 *
 * Staging reads the URL from Secrets Manager, `mandi/staging/make-alerts`
 * (infra/alerts.tf), as a plain string. The value is put there by hand, so it
 * never sits in Terraform state. Local runs and tests can set
 * MAKE_ALERTS_WEBHOOK_URL instead.
 */
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { Alert, AlertResult, Alerts } from "@/server/integrations/alerts";

const DEFAULT_SECRET_ID = "mandi/staging/make-alerts";
const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 10_000;

let cached: { value: string; at: number } | undefined;
let client: SecretsManagerClient | undefined;

/** True only for a Make webhook URL: https://hook.<zone>.make.com/<token>. */
export function isMakeWebhookUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    /^hook\.[a-z0-9]+\.make\.com$/.test(url.hostname) &&
    /^\/[A-Za-z0-9]+$/.test(url.pathname) &&
    url.search === "" &&
    url.hash === ""
  );
}

export async function getMakeWebhookUrl(): Promise<string> {
  const local = process.env.MAKE_ALERTS_WEBHOOK_URL;
  if (local) {
    if (!isMakeWebhookUrl(local)) throw new Error("bad_webhook_url");
    return local;
  }
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  client ??= new SecretsManagerClient({ region: process.env.AWS_REGION ?? "af-south-1" });
  const out = await client.send(
    new GetSecretValueCommand({ SecretId: process.env.MAKE_ALERTS_SECRET_ID ?? DEFAULT_SECRET_ID }),
  );
  const value = out.SecretString?.trim() ?? "";
  if (!isMakeWebhookUrl(value)) throw new Error("bad_webhook_url");
  cached = { value, at: Date.now() };
  return value;
}

/** Test hook: forget the cached URL. */
export function resetMakeAlertsCache(): void {
  cached = undefined;
}

export class MakeAlerts implements Alerts {
  constructor(
    private readonly webhookUrl: () => Promise<string> = getMakeWebhookUrl,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async post(alert: Alert): Promise<AlertResult> {
    let url: string;
    try {
      url = await this.webhookUrl();
    } catch {
      return { ok: false, code: "no_webhook_url" };
    }
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: alert.text }),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Make answers 200 "Accepted"; its body is not read or logged.
      return res.ok ? { ok: true } : { ok: false, code: `http_${res.status}` };
    } catch (err) {
      return { ok: false, code: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network" };
    }
  }
}
