"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useTranslation } from "react-i18next";
import { retryPayment, startPayment, type PaymentFormState } from "@/server/actions/payment";

/**
 * Stage 3b screens: the paywall's email field and "Join Mandi", and the
 * screens back from Paystack (TP32 success, TP33 failed, and "confirming").
 * Presentation only: the server actions and pages decide. No card fields
 * anywhere: Paystack's own page takes the card.
 */

const BUTTON = "block w-full text-center rounded-full bg-terra text-cream px-6 py-3 text-sm font-semibold disabled:opacity-60";
const BUTTON_2 = "block w-full text-center rounded-full border border-brown/20 text-brown px-6 py-3 text-sm disabled:opacity-60";

function Submit({ label, secondary = false }: { label: string; secondary?: boolean }) {
  const { t } = useTranslation("common");
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={secondary ? BUTTON_2 : BUTTON}>
      {pending ? t("joinPayment.wait") : label}
    </button>
  );
}

function FormError({ state }: { state: PaymentFormState }) {
  const { t } = useTranslation("common");
  if (!state.error) return null;
  return (
    <p role="alert" className="text-terra-dark text-sm mt-3">
      {t(`joinPayment.error.${state.error}`)}
    </p>
  );
}

/** The paywall's last part: her email, right above "Join Mandi". */
export function PaywallJoinForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(startPayment, {});
  return (
    <form action={action} className="mt-4 max-w-sm" noValidate>
      <label htmlFor="pay-email" className="block text-sm font-semibold text-brown">
        {t("joinPayment.emailLabel")}
      </label>
      <input
        id="pay-email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        aria-describedby="pay-email-hint"
        className="mt-1 w-full rounded-2xl border border-brown/20 bg-cream-soft px-4 py-3 text-sm text-brown"
      />
      <p id="pay-email-hint" className="mt-1 text-xs text-brown/60">
        {t("joinPayment.emailHint")}
      </p>
      <FormError state={state} />
      <div className="mt-4">
        <Submit label={t("joinPayment.join")} />
      </div>
    </form>
  );
}

/** TP32: her first payment went through (the webhook said so). */
export function PaymentSuccess({ amount }: { amount: string }) {
  const { t } = useTranslation("common");
  return (
    <div className="text-center">
      <h1 className="font-display text-3xl text-brown">{t("joinPayment.success.title")}</h1>
      <p className="text-brown/70 text-sm mt-2">{t("joinPayment.success.body", { amount })}</p>
      <p className="text-brown/70 text-sm mt-2">{t("joinPayment.success.receipt")}</p>
      <Link href="/join/account" className={`${BUTTON} mt-6`}>
        {t("joinPayment.success.cta")}
      </Link>
    </div>
  );
}

function RetryButton({ reference, label, secondary }: { reference: string; label: string; secondary?: boolean }) {
  const [state, action] = useFormState(retryPayment, {});
  return (
    <form action={action}>
      <input type="hidden" name="reference" value={reference} />
      <Submit label={label} secondary={secondary} />
      <FormError state={state} />
    </form>
  );
}

/**
 * TP33. Both buttons start a new Paystack attempt. Without the failed
 * attempt's reference (she came here another way), they go back to the
 * paywall, which asks her email again.
 */
export function PaymentFailed({ reference }: { reference: string | null }) {
  const { t } = useTranslation("common");
  const another = t("joinPayment.failed.anotherCard");
  const same = t("joinPayment.failed.sameCard");
  return (
    <div className="text-center">
      <h1 className="font-display text-2xl text-brown">{t("joinPayment.failed.title")}</h1>
      <p className="text-brown/70 text-sm mt-2">{t("joinPayment.failed.body")}</p>
      <div className="space-y-3 mt-6">
        {reference ? (
          <>
            <RetryButton reference={reference} label={another} />
            <RetryButton reference={reference} label={same} secondary />
          </>
        ) : (
          <>
            <Link href="/join" className={BUTTON}>{another}</Link>
            <Link href="/join" className={BUTTON_2}>{same}</Link>
          </>
        )}
      </div>
      <p className="text-brown/60 text-xs mt-6">{t("joinPayment.help")}</p>
    </div>
  );
}

const CHECK_EVERY_MS = 3_000;
const MAX_CHECKS = 20;

/**
 * Back from Paystack before its webhook has landed. Asks the server again
 * every few seconds (the page re-reads her journey); after about a minute it
 * stops and says so.
 */
export function PaymentConfirming() {
  const { t } = useTranslation("common");
  const router = useRouter();
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    if (checks >= MAX_CHECKS) return;
    const timer = setTimeout(() => {
      router.refresh();
      setChecks((n) => n + 1);
    }, CHECK_EVERY_MS);
    return () => clearTimeout(timer);
  }, [checks, router]);

  return (
    <div className="text-center" role="status" aria-live="polite">
      <h1 className="font-display text-2xl text-brown">{t("joinPayment.confirming.title")}</h1>
      <p className="text-brown/70 text-sm mt-2">
        {checks >= MAX_CHECKS ? t("joinPayment.confirming.slow") : t("joinPayment.confirming.body")}
      </p>
      {checks >= MAX_CHECKS && <p className="text-brown/60 text-xs mt-6">{t("joinPayment.help")}</p>}
    </div>
  );
}
