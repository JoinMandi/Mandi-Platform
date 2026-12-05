/**
 * Payments (Stage 3b): the provider-neutral rules. What a checkout asks for,
 * which plan her price group pays, what a webhook event means for her journey,
 * and which screen she sees when she comes back. Pure — no I/O.
 */
import { JOURNEY_STEPS, type JourneyStep } from "@/lib/domain/journey";
import { priceCentsFor, type PriceGroup } from "@/lib/domain/price-group";
import { fieldIssues, type EmailParams, type PaymentAlertCase } from "@/lib/domain/email-fields";

/** Off unless PAYSTACK_POC_ENABLED is exactly "true" (unset means off). */
export function paystackPocOn(flag: string | undefined): boolean {
  return flag === "true";
}

/** Only a test-mode secret key is ever used. A live key is refused before any call. */
export function isTestSecretKey(key: unknown): key is string {
  return typeof key === "string" && /^sk_test_[A-Za-z0-9]+$/.test(key);
}

/** A Paystack plan code, e.g. `PLN_abc123`. */
export function isPlanCode(code: unknown): code is string {
  return typeof code === "string" && /^PLN_[A-Za-z0-9]+$/.test(code);
}

/** One plan per price group: A pays R99 a month, B pays R149. */
export type PlanCodes = Readonly<Record<PriceGroup, string>>;

export function planFor(group: PriceGroup, plans: PlanCodes): string {
  return plans[group];
}

/** Whole rands for display, from cents: 9900 → "99". */
export function randsFromCents(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/**
 * Her email, asked right before Paystack. Light check only (Paystack does its
 * own); trimmed and lower-cased. Returns null when it can't be an address.
 * The value is never logged.
 */
export function normalisePayerEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  return /^[^\s@<>()",;:]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)
    ? email
    : null;
}

/** Our payment reference: unique per attempt, safe for Paystack (letters, digits, `-`). */
export function paymentReference(uuid: string): string {
  return `mandi-${uuid.toLowerCase()}`;
}

export function isPaymentReference(value: unknown): value is string {
  return typeof value === "string" && /^mandi-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

/** What any provider needs to start one checkout. */
export interface CheckoutRequest {
  reference: string;
  email: string;
  visitorId: string;
  group: PriceGroup;
  amountCents: number;
  /** Where the provider sends her back after paying (or failing). */
  callbackUrl: string;
  /** Where she goes if she closes the provider's page: the same return route, with this attempt's reference. */
  cancelUrl: string;
}

/**
 * Both ways back from checkout land here (the provider's callback, which adds
 * `?reference=`, and its cancel action): the return route looks the attempt up
 * and sends her on to the right screen.
 */
export const RETURN_PATH = "/api/payments/return";

export function buildCheckout(input: {
  reference: string;
  email: string;
  visitorId: string;
  group: PriceGroup;
  origin: string;
}): CheckoutRequest {
  const origin = input.origin.replace(/\/$/, "");
  return {
    reference: input.reference,
    email: input.email,
    visitorId: input.visitorId.trim().toLowerCase(),
    group: input.group,
    amountCents: priceCentsFor(input.group),
    callbackUrl: `${origin}${RETURN_PATH}`,
    cancelUrl: `${origin}${RETURN_PATH}?reference=${encodeURIComponent(input.reference)}`,
  };
}

/** We only ever send her to Paystack's own hosted checkout, over HTTPS. */
export function isPaystackCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.paystack.com" && !url.username && !url.password;
  } catch {
    return false;
  }
}

// ── Webhook events ────────────────────────────────────────────────

/** What a stored webhook event means for her journey. */
export type WebhookOutcome = "paid" | "failed" | "ignore";

/** The few fields kept from a webhook event: never her email or card. */
export interface WebhookSummary {
  outcome: WebhookOutcome;
  reference: string | null;
  visitorId: string | null;
  amountCents: number | null;
  status: string | null;
  plan: string | null;
  /**
   * Stage 8a (TP64b): her provider customer code (charge.success and
   * subscription.create), and, from subscription.create, her subscription
   * code and next payment date. Only there when the event carries them.
   */
  customerCode?: string;
  subscriptionCode?: string;
  /** ISO timestamp. */
  nextPaymentAt?: string;
}

/** A Paystack customer code, e.g. `CUS_xnxdt6s1zg1f4nx`. */
export function isCustomerCode(value: unknown): value is string {
  return typeof value === "string" && /^CUS_[A-Za-z0-9]{1,60}$/.test(value);
}

/** A Paystack subscription code, e.g. `SUB_vsyqdmlzble3uii`. */
export function isSubscriptionCode(value: unknown): value is string {
  return typeof value === "string" && /^SUB_[A-Za-z0-9]{1,60}$/.test(value);
}

/** An ISO timestamp, or undefined. */
export function isoTime(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 40) return undefined;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}

/** We only ever send her to Paystack's own subscription page, over HTTPS. */
export function isPaystackManageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "paystack.com" && url.pathname.startsWith("/manage/subscriptions/") && !url.username && !url.password;
  } catch {
    return false;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isVisitorId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Reads a stored summary back, refusing anything malformed. */
export function readSummary(value: unknown): WebhookSummary {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const outcome = v.outcome === "paid" || v.outcome === "failed" ? v.outcome : "ignore";
  const str = (x: unknown) => (typeof x === "string" && x.length > 0 && x.length <= 200 ? x : null);
  return {
    outcome,
    reference: str(v.reference),
    visitorId: isVisitorId(v.visitorId) ? v.visitorId : null,
    amountCents: typeof v.amountCents === "number" && Number.isInteger(v.amountCents) ? v.amountCents : null,
    status: str(v.status),
    plan: str(v.plan),
    ...(isCustomerCode(v.customerCode) ? { customerCode: v.customerCode } : {}),
    ...(isSubscriptionCode(v.subscriptionCode) ? { subscriptionCode: v.subscriptionCode } : {}),
    ...(isoTime(v.nextPaymentAt) ? { nextPaymentAt: isoTime(v.nextPaymentAt) } : {}),
  };
}

/** Steps after which a payment is already settled: she has paid. */
const PAID_OR_LATER = new Set<JourneyStep>(
  JOURNEY_STEPS.slice(JOURNEY_STEPS.indexOf("matched")).concat("paid"),
);

export function hasPaid(step: JourneyStep | null): boolean {
  return step !== null && PAID_OR_LATER.has(step);
}

/**
 * The journey step a webhook outcome writes, or null when it writes nothing:
 * an ignored event, or a failed attempt after she has already paid (a later
 * failure can't undo a payment).
 */
export function stepForOutcome(outcome: WebhookOutcome, current: JourneyStep | null): JourneyStep | null {
  if (outcome === "paid") return "paid";
  if (outcome === "failed") return hasPaid(current) ? null : "payment_failed";
  return null;
}

/**
 * Before sending her to checkout: which steps to append so the webhook's
 * `paid` / `payment_failed` is an allowed move. Seeing the paywall again after
 * a decline counts; a retry after a failed payment adds nothing.
 */
export function stepsBeforeCheckout(current: JourneyStep | null): JourneyStep[] | "paid" {
  if (hasPaid(current)) return "paid";
  if (current === null) return ["joined", "paywall_seen"];
  if (current === "joined" || current === "declined") return ["paywall_seen"];
  return [];
}

// ── Coming back from checkout ─────────────────────────────────────

/** What the provider's verify call says about one reference (read only). */
export type LookupStatus = "success" | "failed" | "abandoned" | "pending" | "unknown";

export type ReturnView = "success" | "failed" | "confirming" | "paywall";

/**
 * Which screen she sees back from checkout. Only the webhook marks her paid,
 * so "success" needs her journey to say paid; a verify call that says success
 * before the webhook has landed shows "confirming" and checks again.
 */
export function returnView(input: {
  step: JourneyStep | null;
  /** The verify result for the reference she came back with, if any. */
  lookup: LookupStatus | null;
}): ReturnView {
  if (hasPaid(input.step)) return "success";
  switch (input.lookup) {
    case "success":
    case "pending":
      return "confirming";
    case "failed":
      return "failed";
    case "abandoned":
      return "paywall";
    case "unknown":
      return "confirming";
    case null:
      return input.step === "payment_failed" ? "failed" : "paywall";
  }
}

/**
 * Where the return route sends her, and whether it records the failed attempt
 * it just verified. A verified failure is recorded (payment_failed, never
 * paid): Paystack sends no webhook for a declined first payment. Closing
 * Paystack without trying goes back to the paywall.
 */
export function returnTarget(input: {
  step: JourneyStep | null;
  reference: string | null;
  /** The verify result for her own attempt; null without one. */
  lookup: LookupStatus | null;
}): { path: string; recordFailure: boolean } {
  const withRef = (path: string) =>
    input.reference ? `${path}?reference=${encodeURIComponent(input.reference)}` : path;
  if (hasPaid(input.step)) return { path: "/join/success", recordFailure: false };
  switch (input.lookup) {
    case "failed":
      return { path: withRef("/join/failed"), recordFailure: true };
    case "success":
    case "pending":
    case "unknown":
      return { path: withRef("/join/success"), recordFailure: false };
    case "abandoned":
      return { path: "/join", recordFailure: false };
    case null:
      return { path: input.step === "payment_failed" ? "/join/failed" : "/join", recordFailure: false };
  }
}

// ── The team's webhook alerts ─────────────────────────────────────

/**
 * Fields for the team's payment alert about one inbox event: which alert, the
 * Paystack reference and the inbox id. Nothing else. A reference that wouldn't
 * pass the field checks is left out rather than refusing the alert.
 */
export function webhookAlertParams(
  alertCase: Exclude<PaymentAlertCase, "failed">,
  reference: string | null,
  inboxId: number,
): EmailParams {
  const params: Record<string, string> = { alertCase, inboxId: String(inboxId) };
  if (reference && fieldIssues({ reference: { kind: "paymentRef", required: false } }, { reference }, { origin: "" }).length === 0) {
    params.reference = reference;
  }
  return params;
}
