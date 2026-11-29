/**
 * AWS Signature Version 4 for a single fetch() request, no SDK. Server only.
 * Credentials come from the environment (AWS_ACCESS_KEY_ID and friends) or,
 * on the staging EC2 box, from the instance role over IMDSv2.
 */
import { createHash, createHmac } from "node:crypto";

export interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface SignInput {
  method: string;
  url: string;
  region: string;
  service: string;
  headers?: Record<string, string>;
  body?: string;
  credentials: AwsCredentials;
  /** Defaults to now; fixed in tests. */
  date?: Date;
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

/** RFC 3986 encoding, as SigV4 requires (encodeURIComponent leaves !'()* alone). */
function rfc3986(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function amzDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Returns the headers to send: the caller's, plus host, x-amz-date, token and Authorization. */
export function signRequest(input: SignInput): Record<string, string> {
  const url = new URL(input.url);
  const stamp = amzDate(input.date ?? new Date());
  const day = stamp.slice(0, 8);
  const body = input.body ?? "";

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers ?? {})) {
    headers[k.toLowerCase()] = v.trim().replace(/\s+/g, " ");
  }
  headers.host = url.host;
  headers["x-amz-date"] = stamp;
  if (input.credentials.sessionToken) {
    headers["x-amz-security-token"] = input.credentials.sessionToken;
  }

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join("");
  const signedHeaders = names.join(";");

  const path =
    url.pathname
      .split("/")
      .map((seg) => rfc3986(decodeURIComponent(seg)))
      .join("/") || "/";
  const query = Array.from(url.searchParams.entries())
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  const canonicalRequest = [
    input.method.toUpperCase(),
    path,
    query,
    canonicalHeaders,
    signedHeaders,
    sha256Hex(body),
  ].join("\n");

  const scope = `${day}/${input.region}/${input.service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${input.credentials.secretAccessKey}`, day);
  const kRegion = hmac(kDate, input.region);
  const kService = hmac(kRegion, input.service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  headers.authorization =
    `AWS4-HMAC-SHA256 Credential=${input.credentials.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  // fetch sets Host itself and refuses to have it overridden.
  delete headers.host;
  return headers;
}

const IMDS = "http://169.254.169.254";
let cached: (AwsCredentials & { expiresAt: number }) | undefined;

/** Env credentials first, then the EC2 instance role via IMDSv2 (cached until 5 min before expiry). */
export async function getAwsCredentials(): Promise<AwsCredentials> {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (accessKeyId && secretAccessKey) {
    return { accessKeyId, secretAccessKey, sessionToken: process.env.AWS_SESSION_TOKEN || undefined };
  }
  if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached;

  const timeout = () => AbortSignal.timeout(2000);
  const tokenRes = await fetch(`${IMDS}/latest/api/token`, {
    method: "PUT",
    headers: { "X-aws-ec2-metadata-token-ttl-seconds": "300" },
    signal: timeout(),
  });
  if (!tokenRes.ok) throw new Error(`IMDS token: ${tokenRes.status}`);
  const token = await tokenRes.text();
  const auth = { "X-aws-ec2-metadata-token": token };

  const base = `${IMDS}/latest/meta-data/iam/security-credentials/`;
  const roleRes = await fetch(base, { headers: auth, signal: timeout() });
  if (!roleRes.ok) throw new Error(`IMDS role: ${roleRes.status}`);
  const role = (await roleRes.text()).split("\n")[0].trim();

  const credRes = await fetch(base + role, { headers: auth, signal: timeout() });
  if (!credRes.ok) throw new Error(`IMDS credentials: ${credRes.status}`);
  const c = (await credRes.json()) as {
    AccessKeyId: string;
    SecretAccessKey: string;
    Token: string;
    Expiration: string;
  };
  cached = {
    accessKeyId: c.AccessKeyId,
    secretAccessKey: c.SecretAccessKey,
    sessionToken: c.Token,
    expiresAt: Date.parse(c.Expiration),
  };
  return cached;
}
