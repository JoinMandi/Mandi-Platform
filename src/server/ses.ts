/**
 * Amazon SES (v2 API, af-south-1) over fetch with SigV4. Server only, no SDK.
 * The custom MAIL FROM domain (mail.joinmandi.com) is set on the SES
 * identity, not per message.
 */
import { getAwsCredentials, signRequest } from "@/server/aws-sigv4";

export const SES_REGION = "af-south-1";
const ENDPOINT = `https://email.${SES_REGION}.amazonaws.com/v2/email/outbound-emails`;

/** Sends one plain-text email. Returns false on any failure, never throws. */
export async function sendSesEmail(args: {
  from: string;
  to: string;
  subject: string;
  text: string;
}): Promise<boolean> {
  const body = JSON.stringify({
    FromEmailAddress: args.from,
    Destination: { ToAddresses: [args.to] },
    Content: {
      Simple: {
        Subject: { Data: args.subject, Charset: "UTF-8" },
        Body: { Text: { Data: args.text, Charset: "UTF-8" } },
      },
    },
  });

  try {
    const credentials = await getAwsCredentials();
    const headers = signRequest({
      method: "POST",
      url: ENDPOINT,
      region: SES_REGION,
      service: "ses",
      headers: { "Content-Type": "application/json" },
      body,
      credentials,
    });
    const res = await fetch(ENDPOINT, { method: "POST", headers, body });
    if (!res.ok) {
      // Status and SES error type only; no addresses in logs.
      console.error("SES send failed", res.status, res.headers.get("x-amzn-errortype"));
      return false;
    }
    return true;
  } catch (err) {
    console.error("SES send failed", err instanceof Error ? err.message : "unknown error");
    return false;
  }
}
