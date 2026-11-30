"use client";

import Image from "next/image";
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
 *
 * TP32 and TP33 follow Evelien's board "5 · Paying and joining": full screen
 * on a phone. On a computer (lg, 1024 px and wider) TP32 centres everything
 * on the full-screen gradient, and TP33 uses the same split as /language. English is the board's; Afrikaans is machine-drafted for the
 * translator (public/locales/af, joinPayment._status).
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

/** The board's screen: full height on a phone; each screen sets its own computer layout. */
function Screen({ className, inner, children }: { className: string; inner: string; children: React.ReactNode }) {
  return (
    <main className={`min-h-[100dvh] ${className}`}>
      <div className={`mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col px-6 pb-8 pt-10 ${inner}`}>{children}</div>
    </main>
  );
}

function Logo({ className = "" }: { className?: string }) {
  return (
    <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} priority className={`block h-auto w-[110px] ${className}`} />
  );
}

/** TP32: her first payment went through (the webhook said so). */
export function PaymentSuccess({ amount }: { amount: string }) {
  const { t } = useTranslation("common");
  return (
    <Screen
      className="bg-[linear-gradient(170deg,#FFE58A,#FFC04D_45%,#FF934B)] lg:bg-[linear-gradient(160deg,#FFE58A,#FFC04D_45%,#FF934B)]"
      inner="lg:max-w-none lg:items-center lg:justify-center lg:gap-5 lg:p-10 lg:text-center"
    >
      <Logo className="lg:w-[200px]" />
      <h1 className="mt-10 font-display text-[34px] font-bold leading-tight text-brown lg:mt-0 lg:text-[56px]">
        {t("joinPayment.success.title")}
      </h1>
      <p className="mt-3 text-base text-brown lg:mt-0 lg:text-[19px]">{t("joinPayment.success.body", { amount })}</p>
      <p className="mt-3 text-base font-semibold text-brown lg:mt-0 lg:text-[19px]">{t("joinPayment.success.glad")}</p>
      <Link
        href="/join/account"
        className="mt-auto block w-full rounded-full bg-cream px-6 py-3.5 text-center text-sm font-semibold text-brown shadow-warm lg:mt-0 lg:w-auto lg:px-10"
      >
        {t("joinPayment.success.cta")}
      </Link>
    </Screen>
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
    <Screen className="bg-cream" inner="lg:mx-0 lg:max-w-none lg:flex-row lg:p-0">
      {/* Computer (lg): a 440 px gradient panel on the left, as on /language. */}
      <div className="lg:w-[440px] lg:flex-shrink-0 lg:bg-mandi-split lg:px-11 lg:py-10">
        <Logo />
        <h1 className="mt-10 font-display text-[28px] leading-tight text-brown lg:text-[38px] lg:font-bold">
          {t("joinPayment.failed.title")}
        </h1>
      </div>
      <div className="flex flex-1 flex-col lg:justify-center lg:gap-4 lg:px-16 lg:py-11">
        <p className="mt-3 text-base text-brown/80 lg:mt-0 lg:text-[18px]">{t("joinPayment.failed.body")}</p>
        <div className="mt-5 rounded-3xl border border-cream-deep bg-cream-soft p-5 text-sm text-brown lg:mt-0">
          <strong className="font-semibold">{t("joinPayment.failed.worthTryLead")}</strong>{" "}
          {t("joinPayment.failed.worthTryBody")}
        </div>
        <div className="mt-auto space-y-3 pt-8 lg:mt-0 lg:flex lg:flex-col lg:gap-4 lg:space-y-0 lg:pt-0">
          <div className="space-y-3 lg:flex lg:items-start lg:gap-3 lg:space-y-0">
            {reference ? (
              <>
                <RetryButton reference={reference} label={another} />
                <RetryButton reference={reference} label={same} secondary />
              </>
            ) : (
              <>
                <Link href="/join" className={`${BUTTON} lg:w-auto`}>{another}</Link>
                <Link href="/join" className={`${BUTTON_2} lg:w-auto`}>{same}</Link>
              </>
            )}
          </div>
          <p className="pt-2 text-center text-xs text-brown/60 lg:pt-0 lg:text-left lg:text-sm">{t("joinPayment.help")}</p>
        </div>
      </div>
    </Screen>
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
