/**
 * Payments, the application side (Stage 3b). Server only; not a Server Action.
 *
 * - `receiveWebhook` checks the provider's signature on the raw body and
 *   stores the event once in the inbox. The route answers 200 straight after.
 * - `processInboxEvent` claims one stored event and, for a paid or failed
 *   payment, writes her journey step through `recordJourneyStep`. Only this
 *   path ever marks her `paid` or `payment_failed`. A failed payment queues an
 *   alert to Busi (PAYMENT_ALERT_TO) in the outbox.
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
  returnView,
  stepForOutcome,
  stepsBeforeCheckout,
  type ReturnView,
} from "@/lib/domain/payment";
import { priceCentsFor } from "@/lib/domain/price-group";
import type { VisitorRow } from "@/lib/types/database";
import {
  claimInboxEvent,
  insertInboxEvent,
  markInboxProcessed,
  releaseInboxEvent,
  unprocessedInboxIds,
} from "@/server/data/payment-inbox";
import { findVisitor } from "@/server/data/visitors";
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
  /** Busi's address. Defaults to PAYMENT_ALERT_TO. */
  alertTo?: string | null;
}

function codeOf(error: unknown): string {
  if (error instanceof PaymentProviderError) return error.code;
  if (error instanceof Error) return error.name;
  return "unknown";
}

/** PAYMENT_ALERT_TO, if it is one plain address. */
export function paymentAlertAddress(value: string | undefined = process.env.PAYMENT_ALERT_TO): string | null {
  const v = value?.trim();
  return v && isPlainAddress(v) ? v : null;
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

/**
 * Processes one stored event, once. Returns its result code, or null when the
 * row was already processed or is being processed elsewhere.
 */
export async function processInboxEvent(id: number, deps: PaymentDeps = {}): Promise<string | null> {
  const service = deps.service ?? withService;
  const row = await service((db) => claimInboxEvent(db, id));
  if (!row) return null;

  try {
    const summary = readSummary(row.summary);
    let result = "ignored";
    let alertKey: string | null = null;

    if (summary.outcome !== "ignore") {
      const visitor = summary.visitorId ? await service((db) => findVisitor(db, summary.visitorId!)) : null;
      if (!visitor) {
        result = "no_visitor";
      } else {
        const step = stepForOutcome(summary.outcome, await currentJourneyStep(visitor.visitor_id, service));
        if (!step) {
          result = "already_paid";
        } else {
          try {
            const meta = { provider: row.provider, reference: summary.reference, amount_cents: summary.amountCents };
            const record = await recordJourneyStep(visitor, step, meta, service);
            result = record.recorded ? step : `${step}_again`;
            if (step === "payment_failed") alertKey = `payment-failed:${row.provider}:${row.event_id}`;
          } catch (error) {
            if (!(error instanceof JourneyMoveError)) throw error;
            result = "move_refused";
          }
        }
      }
    }

    const alertTo = deps.alertTo === undefined ? paymentAlertAddress() : deps.alertTo;
    let queued = false;
    await service(async (db) => {
      if (alertKey && alertTo) {
        queued = await queueEmail(db, { key: alertKey, template: "payment-failed-alert", lang: "en", to: alertTo });
      }
      await markInboxProcessed(db, id, result);
    });
    if (alertKey && !alertTo) console.warn("[payments] PAYMENT_ALERT_TO is not set: failed-payment alert skipped");
    if (alertKey && queued) {
      const dispatch = deps.dispatch ?? ((opts: { key: string }) => dispatchEmails(opts));
      await dispatch({ key: alertKey }).catch(() => console.error("[payments] alert dispatch failed"));
    }
    return result;
  } catch (error) {
    const code = codeOf(error);
    await service((db) => releaseInboxEvent(db, id, `error:${code}`)).catch(() => {});
    console.error(`[payments] inbox ${id} failed: ${code}`);
    return `error:${code}`;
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
