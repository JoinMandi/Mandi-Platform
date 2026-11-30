import { NextResponse } from "next/server";
import { processInboxEvent, receiveWebhook } from "@/server/payments";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

/** Paystack's events are small; anything bigger is not one of them. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * Paystack webhooks (Stage 3b). The signature is checked on the raw body as
 * received, before anything is parsed or stored: a wrong one is a 401 and
 * stores nothing. A signed event is stored once in the inbox, then answered
 * 200 straight away; processing runs after the response, and the sweep job
 * picks up anything it didn't finish. If the inbox can't be written, the 500
 * makes Paystack send it again.
 */
export async function POST(req: Request) {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "too large" }, { status: 413, headers: NO_STORE });
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "too large" }, { status: 413, headers: NO_STORE });
  }

  let receipt;
  try {
    receipt = await receiveWebhook("paystack", raw, req.headers);
  } catch (error) {
    console.error(`[payments] webhook not stored: ${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "unavailable" }, { status: 500, headers: NO_STORE });
  }
  if (receipt.status === 401) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401, headers: NO_STORE });
  }

  const { inboxId } = receipt;
  if (inboxId !== null) {
    // After the response: the app runs as one long-lived Node server, so the
    // promise carries on. The sweep is the safety net if it doesn't.
    setImmediate(() => void processInboxEvent(inboxId));
  }
  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
}
