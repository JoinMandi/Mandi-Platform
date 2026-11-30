// Called by EventBridge Scheduler with {"job": "<name>"}. POSTs to the app's
// /api/cron/<name> with the shared secret, and fails (so Lambda retries, then
// sends the event to the dead-letter queue) on anything but a 2xx.
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

const JOBS = new Set(["sweep", "daily-digest"]);
const secrets = new SecretsManagerClient({});
let secret;

async function cronSecret() {
  secret ??= (await secrets.send(new GetSecretValueCommand({ SecretId: process.env.CRON_SECRET_ARN })))
    .SecretString;
  return secret;
}

export async function handler(event) {
  const job = event?.job;
  if (!JOBS.has(job)) throw new Error(`unknown job: ${String(job).slice(0, 40)}`);

  const res = await fetch(`${process.env.CRON_BASE_URL}/${job}`, {
    method: "POST",
    headers: { authorization: `Bearer ${await cronSecret()}` },
    signal: AbortSignal.timeout(50_000),
  });
  const body = (await res.text()).slice(0, 500);
  if (res.status === 401) secret = undefined; // re-read next time, in case it was rotated
  if (!res.ok) throw new Error(`${job}: HTTP ${res.status} ${body}`);
  console.log(`${job}: HTTP ${res.status} ${body}`);
  return { job, status: res.status };
}
