/**
 * Stage 3a: one Paystack test-mode subscription, started on Paystack's hosted
 * page. The rules that decide what is sent to Paystack and what comes back.
 * Pure — no I/O.
 */

/** Off unless PAYSTACK_POC_ENABLED is exactly "true" (unset means off). */
export function paystackPocOn(flag: string | undefined): boolean {
  return flag === "true";
}

/**
 * Only a test-mode secret key is ever used. A live key (`sk_live_…`) or
 * anything else is refused before any call to Paystack.
 */
export function isTestSecretKey(key: unknown): key is string {
  return typeof key === "string" && /^sk_test_[A-Za-z0-9]+$/.test(key);
}

/** A Paystack plan code, e.g. `PLN_abc123`. */
export function isPlanCode(code: unknown): code is string {
  return typeof code === "string" && /^PLN_[A-Za-z0-9]+$/.test(code);
}

/**
 * The amount sent with the initialise call, in cents (ZAR). Paystack charges
 * the plan's own amount when a plan is given, so this only has to be present;
 * it matches the R149 shown on /join/pay.
 */
export const POC_AMOUNT_CENTS = 14_900;

/**
 * Paystack needs an email to start a transaction, and she has not given one
 * yet at /join/pay. So the pilot sends a pseudonymous address built from her
 * visitor id: no PII leaves Mandi, and the address has no mailbox.
 */
export const PILOT_EMAIL_DOMAIN = "pilot.joinmandi.com";

export function pilotPaystackEmail(visitorId: string): string {
  return `visitor-${visitorId.trim().toLowerCase()}@${PILOT_EMAIL_DOMAIN}`;
}

export type InitializeBody = {
  email: string;
  amount: number;
  currency: "ZAR";
  plan: string;
  channels: ["card"];
  callback_url: string;
  metadata: { pilot_visitor_id: string };
};

/** The body of POST /transaction/initialize: card only, her visitor id in the metadata. */
export function buildInitializeBody(input: {
  visitorId: string;
  planCode: string;
  origin: string;
}): InitializeBody {
  const visitorId = input.visitorId.trim().toLowerCase();
  return {
    email: pilotPaystackEmail(visitorId),
    amount: POC_AMOUNT_CENTS,
    currency: "ZAR",
    plan: input.planCode,
    channels: ["card"],
    callback_url: `${input.origin.replace(/\/$/, "")}/join/success`,
    metadata: { pilot_visitor_id: visitorId },
  };
}

/** We only ever send her to Paystack's own hosted checkout, over HTTPS. */
export function isPaystackCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.paystack.com";
  } catch {
    return false;
  }
}
