/**
 * Data access — web.member_subscriptions (TP64b). Service role only. Her
 * Paystack customer and subscription codes, from the signed webhook; never
 * her email or card.
 */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { MemberSubscriptionRow } from "@/lib/types/database";
import type { PaymentProviderName } from "@/server/integrations/payment-provider";

/** From a paid charge: ties her customer code to her visitor. A later charge never moves it to someone else. */
export async function linkCustomer(
  db: Db,
  provider: PaymentProviderName,
  customerCode: string,
  visitorId: string,
): Promise<void> {
  await run(
    db,
    `insert into web.member_subscriptions (provider, customer_code, visitor_id) values ($1, $2, $3)
     on conflict (provider, customer_code) do update
       set visitor_id = coalesce(web.member_subscriptions.visitor_id, excluded.visitor_id), updated_at = now()`,
    [provider, customerCode, visitorId],
  );
}

/**
 * From subscription.create: her subscription code and next payment date. It
 * can arrive before the charge, so the row may not have her visitor yet.
 */
export async function saveSubscription(
  db: Db,
  provider: PaymentProviderName,
  customerCode: string,
  subscriptionCode: string,
  nextPaymentAt: string | null,
): Promise<void> {
  await run(
    db,
    `insert into web.member_subscriptions (provider, customer_code, subscription_code, next_payment_at)
     values ($1, $2, $3, $4)
     on conflict (provider, customer_code) do update
       set subscription_code = excluded.subscription_code,
           next_payment_at = coalesce(excluded.next_payment_at, web.member_subscriptions.next_payment_at),
           updated_at = now()`,
    [provider, customerCode, subscriptionCode, nextPaymentAt],
  );
}

/** Her subscription, by her visitor. */
export function subscriptionForVisitor(db: Db, visitorId: string): Promise<MemberSubscriptionRow | null> {
  return one<MemberSubscriptionRow>(
    db,
    `select * from web.member_subscriptions
      where visitor_id = $1 and subscription_code is not null
      order by updated_at desc limit 1`,
    [visitorId],
  );
}
