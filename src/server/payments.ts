/**
 * Payments, the application side (Stage 3b). Server only; not a Server Action.
 *
 * - `receiveWebhook` checks the provider's signature on the raw body and
 *   stores the event once in the inbox. The route answers 200 straight after.
 * - `processInboxEvent` claims one stored event and, for a paid or failed
 *   payment, writes her journey step through `recordJourneyStep`. Only this
 *   path ever marks her `paid` or `payment_failed`. Paid gives her a pilot
 *   number (P-0142). A failed payment queues an alert to Busi
 *   (PAYMENT_ALERT_TO) in the outbox, never to #pilot-alerts. So do a paid
 *   charge for a visitor we no longer hold and an event given up after five
 *   tries; those two carry the Paystack reference and the inbox id, nothing more.
 * - `beginCheckout` / `retryCheckout` start a hosted checkout for her plan.
 * - `paymentReturn` decides the screen she sees back from checkout. It reads
 *   her journey and the provider's verify call, and writes nothing.
 *
 * Her email goes to the provider and nowhere else: it is not stored, and it
 * is never logged. Logs carry short codes only.
 */
import { randomUUID } from "node:crypto";
import { JourneyMoveError, type JourneyStep } from "@/lib/domain/journey";
import {
  buildCheckout,
  hasPaid,
  isPaymentReference,
  paymentReference,
  readSummary,
  returnTarget,
  webhookAlertParams,
  returnView,
  stepForOutcome,
  stepsBeforeCheckout,
  type LookupStatus,
  type ReturnView,
} from "@/lib/domain/payment";
import type { EmailParams } from "@/lib/domain/email-fields";
import { priceCentsFor } from "@/lib/domain/price-group";
import type { VisitorRow } from "@/lib/types/database";
import {
  claimInboxEvent,
  insertInboxEvent,
  markInboxProcessed,
  releaseInboxEvent,
  unprocessedInboxIds,
} from "@/server/data/payment-inbox";
import { lastJourneyEventAt } from "@/server/data/journey-events";
import { linkCustomer, saveSubscription } from "@/server/data/member-subscriptions";
import { assignPilotNo, findVisitor } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { isPlainAddress } from "@/server/integrations/mailer";
import {
  PaymentProviderError,
  type PaymentProvider,
  type PaymentProviderName,
} from "@/server/integrations/payment-provider";
import { getPaymentProvider } from "@/server/integrations/payments";
import {
  currentJourneyStep,
  recordJoined,
  recordJourneyStep,
  type ServiceRunner,
} from "@/server/journey-events";

export type Visitor = Pick<VisitorRow, "visitor_id" | "price_group">;

export interface PaymentDeps {
  service?: ServiceRunner;
  provider?: PaymentProvider;
  /** Sends the alert straight away; the sweep would otherwise send it within 15 minutes. */
  dispatch?: (opts: { key: string }) => Promise<unknown>;
  /** Busi's address. Defaults to PAYMENT_ALERT_TO, then dev@joinmandi.com. */
  alertTo?: string;
}

function codeOf(error: unknown): string {
  if (error instanceof PaymentProviderError) return error.code;
  if (error instanceof Error) return error.name;
  return "unknown";
}

/** Where failed-payment alerts go when PAYMENT_ALERT_TO is unset. */
export const DEFAULT_PAYMENT_ALERT_TO = "dev@joinmandi.com";

/** PAYMENT_ALERT_TO if it is one plain address, otherwise dev@joinmandi.com. */
export function paymentAlertAddress(value: string | undefined = process.env.PAYMENT_ALERT_TO): string {
  const v = value?.trim();
  return v && isPlainAddress(v) ? v : DEFAULT_PAYMENT_ALERT_TO;
}

// ── Writing paid / payment_failed ─────────────────────────────────

type StepWrite = { result: string; alertKey: string | null };

/**
 * Writes the journey step for a paid or failed payment through
 * recordJourneyStep. A failure after she has paid writes nothing. A failed
 * payment's alert is keyed by its reference, so each attempt alerts once,
 * whichever path (webhook or return) saw it first.
 */
async function writePaymentStep(
  visitor: Visitor,
  outcome: "paid" | "failed",
  provider: PaymentProviderName,
  reference: string | null,
  meta: Record<string, unknown>,
  service: ServiceRunner,
): Promise<StepWrite> {
  const step = stepForOutcome(outcome, await currentJourneyStep(visitor.visitor_id, service));
  if (!step) return { result: "already_paid", alertKey: null };
  try {
    const record = await recordJourneyStep(visitor, step, { provider, reference, ...meta }, service);
    // Her pilot ID (P-0142), the only handle the team uses for her in Slack.
    // Given once; a retried webhook gets the same number.
    if (step === "paid") await service((db) => assignPilotNo(db, visitor.visitor_id));
    return {
      result: record.recorded ? step : `${step}_again`,
      alertKey: step === "payment_failed" && reference ? `payment-failed:${provider}:${reference}` : null,
    };
  } catch (error) {
    if (!(error instanceof JourneyMoveError)) throw error;
    return { result: "move_refused", alertKey: null };
  }
}

async function dispatchAlert(key: string, deps: PaymentDeps): Promise<void> {
  const dispatch = deps.dispatch ?? ((opts: { key: string }) => dispatchEmails(opts));
  await dispatch({ key }).catch(() => console.error("[payments] alert dispatch failed"));
}

// ── Webhook ───────────────────────────────────────────────────────

export type WebhookReceipt =
  | { status: 401 }
  | { status: 200; inboxId: number | null };

/**
 * Checks the signature, then stores the event once. A wrong signature stores
 * nothing. A replay, or a signed body we can't read, is answered 200 with
 * nothing new to process, so the provider stops retrying it.
 */
export async function receiveWebhook(
  providerName: PaymentProviderName,
  rawBody: string,
  headers: Headers,
  deps: PaymentDeps = {},
): Promise<WebhookReceipt> {
  const provider = deps.provider ?? getPaymentProvider(providerName);
  if (!(await provider.verifyWebhook(rawBody, headers))) return { status: 401 };
  const parsed = provider.parseWebhook(rawBody);
  if (!parsed) return { status: 200, inboxId: null };

  const service = deps.service ?? withService;
  const inboxId = await service((db) =>
    insertInboxEvent(db, {
      provider: provider.name,
      event_id: parsed.eventId,
      event_type: parsed.eventType,
      reference: parsed.summary.reference,
      summary: parsed.summary,
    }),
  );
  return { status: 200, inboxId };
}

/** Claims after which a still-failing inbox row is marked processed ("gave_up:…") and the team is alerted. */
export const MAX_INBOX_ATTEMPTS = 5;

/**
 * Processes one stored event, once. Returns its result code, or null when the
 * row was already processed or is being processed elsewhere.
 */
export async function processInboxEvent(id: number, deps: PaymentDeps = {}): Promise<string | null> {
  const service = deps.service ?? withService;
  const row = await service((db) => claimInboxEvent(db, id));
  if (!row) return null;

  const alertTo = deps.alertTo ?? paymentAlertAddress();

  // A row that keeps failing is closed, not retried by every sweep forever,
  // and the team hears about it (reference and inbox id only).
  if (row.attempts > MAX_INBOX_ATTEMPTS) {
    const result = `gave_up:${(row.result ?? "unknown").slice(0, 40)}`;
    const key = `payment-gave-up:${row.provider}:${id}`;
    let queued = false;
    try {
      await service(async (db) => {
        queued = await queueEmail(db, { key, template: "payment-failed-alert", lang: "en", to: alertTo, params: webhookAlertParams("gave_up", row.reference, id) });
        await markInboxProcessed(db, id, result);
      });
    } catch (error) {
      // Still close it: an alert that can't be queued must not bring the retries back.
      console.error(`[payments] inbox ${id} gave_up alert not queued: ${codeOf(error)}`);
      await service((db) => markInboxProcessed(db, id, result));
    }
    console.error(`[payments] inbox ${id} ${result}`);
    if (queued) await dispatchAlert(key, deps);
    return result;
  }

  try {
    const summary = readSummary(row.summary);
    let write: StepWrite = { result: "ignored", alertKey: null };

    // An event naming a visitor we no longer hold (erased, or the staging
    // reset): log the code and write nothing about her. No journey step, no
    // subscription codes, no error, so it is not retried. A paid charge also
    // alerts the team (reference and inbox id only): money came in for her.
    const visitor = summary.visitorId ? await service((db) => findVisitor(db, summary.visitorId!)) : null;
    const goneVisitor = summary.visitorId !== null && visitor === null;
    let alertParams: EmailParams | undefined;

    if (goneVisitor) {
      const paid = summary.outcome === "paid";
      write = { result: "no_visitor", alertKey: paid ? `payment-no-visitor:${row.provider}:${id}` : null };
      if (paid) alertParams = webhookAlertParams("no_visitor", summary.reference ?? row.reference, id);
    } else if (summary.outcome !== "ignore") {
      write = visitor
        ? await writePaymentStep(visitor, summary.outcome, row.provider, summary.reference, { amount_cents: summary.amountCents, via: "webhook" }, service)
        : { result: "no_visitor", alertKey: null };
    }
    if (write.result === "no_visitor") console.info(`[payments] inbox ${id} no_visitor`);

    const alertKey = write.alertKey;
    let queued = false;
    await service(async (db) => {
      if (!goneVisitor) await keepSubscriptionCodes(db, row.provider, summary);
      if (alertKey) queued = await queueEmail(db, { key: alertKey, template: "payment-failed-alert", lang: "en", to: alertTo, params: alertParams });
      await markInboxProcessed(db, id, write.result);
    });
    if (alertKey && queued) await dispatchAlert(alertKey, deps);
    return write.result;
  } catch (error) {
    const code = codeOf(error);
    await service((db) => releaseInboxEvent(db, id, `error:${code}`)).catch(() => {});
    console.error(`[payments] inbox ${id} failed: ${code}`);
    return `error:${code}`;
  }
}

/**
 * Stage 8a (TP64b): her customer code from a paid charge (tied to her visitor),
 * and her subscription code from subscription.create, so the server can make
 * her "Change or cancel my membership" link. Codes only, never her email.
 */
async function keepSubscriptionCodes(
  db: Parameters<Parameters<ServiceRunner>[0]>[0],
  provider: PaymentProviderName,
  summary: ReturnType<typeof readSummary>,
): Promise<void> {
  if (!summary.customerCode) return;
  if (summary.outcome === "paid" && summary.visitorId) {
    await linkCustomer(db, provider, summary.customerCode, summary.visitorId);
  }
  if (summary.subscriptionCode) {
    await saveSubscription(db, provider, summary.customerCode, summary.subscriptionCode, summary.nextPaymentAt ?? null);
  }
}

/** For the sweep job: any event the immediate processing missed. Counts only. */
export async function sweepPaymentInbox(deps: PaymentDeps = {}): Promise<{ inboxProcessed: number }> {
  const service = deps.service ?? withService;
  const ids = await service((db) => unprocessedInboxIds(db, 50));
  let inboxProcessed = 0;
  for (const id of ids) {
    if ((await processInboxEvent(id, deps)) !== null) inboxProcessed++;
  }
  return { inboxProcessed };
}

// ── Checkout ──────────────────────────────────────────────────────

export type CheckoutOutcome =
  | { kind: "redirect"; url: string }
  | { kind: "paid" }
  | { kind: "error"; code: string };

/**
 * Starts one hosted checkout for her price group's plan, card only. First
 * makes sure her journey is at the paywall, so the webhook's `paid` or
 * `payment_failed` is an allowed move. `email` is sent to the provider only.
 */
export async function beginCheckout(
  visitor: Visitor,
  email: string,
  deps: PaymentDeps = {},
): Promise<CheckoutOutcome> {
  const service = deps.service ?? withService;
  try {
    const before = stepsBeforeCheckout(await currentJourneyStep(visitor.visitor_id, service));
    if (before === "paid") return { kind: "paid" };
    for (const step of before) {
      if (step === "joined") await recordJoined(visitor, service);
      else await recordJourneyStep(visitor, step, {}, service);
    }

    const provider = deps.provider ?? getPaymentProvider();
    const url = await provider.startCheckout(
      buildCheckout({
        reference: paymentReference(randomUUID()),
        email,
        visitorId: visitor.visitor_id,
        group: visitor.price_group,
        origin: emailContext().origin,
      }),
    );
    return { kind: "redirect", url };
  } catch (error) {
    const code = codeOf(error);
    console.error(`[payments] checkout failed: ${code}`);
    return { kind: "error", code };
  }
}

/**
 * "Try another card" / "Try the same card again": a new checkout with the
 * email she gave last time, read back from the provider by that attempt's
 * reference. Only when the reference is hers.
 */
export async function retryCheckout(
  visitor: Visitor,
  reference: string,
  deps: PaymentDeps = {},
): Promise<CheckoutOutcome> {
  if (!isPaymentReference(reference)) return { kind: "error", code: "bad_reference" };
  const provider = deps.provider ?? getPaymentProvider();
  let email: string | null;
  try {
    const found = await provider.lookup(reference);
    if (found.visitorId !== visitor.visitor_id) return { kind: "error", code: "not_hers" };
    email = found.email;
  } catch (error) {
    const code = codeOf(error);
    console.error(`[payments] retry lookup failed: ${code}`);
    return { kind: "error", code };
  }
  if (!email) return { kind: "error", code: "no_email" };
  return beginCheckout(visitor, email, { ...deps, provider });
}

// ── Back from checkout ────────────────────────────────────────────

export interface PaymentReturn {
  view: ReturnView;
  /** Her plan's monthly amount, in cents. */
  amountCents: number;
  step: JourneyStep | null;
}

/**
 * The email she gave Paystack, to fill in on /join/account (TP21). Read back
 * from the provider by the reference on her `paid` event; never stored or
 * logged here. Null when she hasn't paid or the provider can't say.
 */
export async function paidEmailFor(visitor: Visitor, deps: PaymentDeps = {}): Promise<string | null> {
  const service = deps.service ?? withService;
  const paid = await service((db) => lastJourneyEventAt(db, visitor.visitor_id, "paid"));
  const reference = typeof paid?.meta?.reference === "string" ? paid.meta.reference : null;
  if (!reference || !isPaymentReference(reference)) return null;
  try {
    const found = await (deps.provider ?? getPaymentProvider()).lookup(reference);
    return found.visitorId === visitor.visitor_id ? found.email : null;
  } catch (error) {
    console.error(`[payments] verify failed: ${codeOf(error)}`);
    return null;
  }
}

/**
 * Reads her state for the return screens. Writes nothing: opening
 * /join/success can never mark her paid. A reference that isn't hers is
 * ignored.
 */
export async function paymentReturn(
  visitor: Visitor,
  reference: string | null,
  deps: PaymentDeps = {},
): Promise<PaymentReturn> {
  const service = deps.service ?? withService;
  const step = await currentJourneyStep(visitor.visitor_id, service);
  let lookup: Parameters<typeof returnView>[0]["lookup"] = null;
  if (!hasPaid(step) && reference && isPaymentReference(reference)) {
    try {
      const found = await (deps.provider ?? getPaymentProvider()).lookup(reference);
      lookup = found.visitorId === visitor.visitor_id ? found.status : null;
    } catch (error) {
      console.error(`[payments] verify failed: ${codeOf(error)}`);
      lookup = "unknown";
    }
  }
  return { view: returnView({ step, lookup }), amountCents: priceCentsFor(visitor.price_group), step };
}

/**
 * The return route (Paystack's callback and its cancel action): looks her
 * attempt up with the read-only verify call and picks the next screen. A
 * verified failed attempt is recorded as payment_failed (and alerts), because
 * Paystack sends no webhook for a declined first payment. This path never
 * records paid: only the webhook does.
 */
export async function handlePaymentReturn(
  visitor: Visitor | null,
  reference: string | null,
  deps: PaymentDeps = {},
): Promise<string> {
  if (!visitor) return "/join";
  const service = deps.service ?? withService;
  const ref = reference && isPaymentReference(reference) ? reference : null;
  const step = await currentJourneyStep(visitor.visitor_id, service);
  const provider = deps.provider ?? getPaymentProvider();

  let lookup: LookupStatus | null = null;
  if (ref && !hasPaid(step)) {
    try {
      const found = await provider.lookup(ref);
      lookup = found.visitorId === visitor.visitor_id ? found.status : null;
    } catch (error) {
      console.error(`[payments] verify failed: ${codeOf(error)}`);
      lookup = "unknown";
    }
  }

  const target = returnTarget({ step, reference: ref, lookup });
  if (target.recordFailure && ref) {
    try {
      const write = await writePaymentStep(visitor, "failed", provider.name, ref, { via: "return" }, service);
      if (write.alertKey) {
        const key = write.alertKey;
        const queued = await service((db) =>
          queueEmail(db, { key, template: "payment-failed-alert", lang: "en", to: deps.alertTo ?? paymentAlertAddress() }),
        );
        if (queued) await dispatchAlert(key, deps);
      }
    } catch (error) {
      console.error(`[payments] recording the failed return failed: ${codeOf(error)}`);
    }
  }
  return target.path;
}
