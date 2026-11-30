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

/** Stage 1c's standard buttons, as on the board for TP32/TP33. Same height: the outline's 2 px border comes out of its padding. */
const MAIN_BUTTON =
  "block w-full text-center rounded-full bg-mandi-button px-8 py-4 text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)] disabled:opacity-60 lg:w-auto lg:py-3.5";
const OUTLINE_BUTTON =
  "block w-full text-center rounded-full border-2 border-[#F7A267] bg-white px-8 py-3.5 text-base font-bold text-terra-dark disabled:opacity-60 lg:w-auto lg:py-3";

const HELP_EMAIL = "hello@joinmandi.com";

/** "Still stuck? hello@joinmandi.com", with the address as a mailto link. */
function Help({ className }: { className: string }) {
  const { t } = useTranslation("common");
  const [before, after = ""] = t("joinPayment.help").split(HELP_EMAIL);
  return (
    <p className={className}>
      {before}
      <a href={`mailto:${HELP_EMAIL}`} className="text-terra underline underline-offset-2">
        {HELP_EMAIL}
      </a>
      {after}
    </p>
  );
}

function Submit({ label, className }: { label: string; className: string }) {
  const { t } = useTranslation("common");
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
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

/**
 * The paywall's last part: her email, right above "Join Mandi" (Stage 3b),
 * with the Stage 4 board's gradient button. `beside` sits next to the button
 * ("Not now").
 */
export function PaywallJoinForm({ beside }: { beside?: React.ReactNode }) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(startPayment, {});
  return (
    <form action={action} className="flex flex-col gap-1" noValidate>
      <label htmlFor="pay-email" className="block text-sm font-bold text-brown">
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
        className="w-full rounded-2xl border-2 border-cream-deep bg-white px-4 py-3 text-base text-brown focus:border-coral focus:outline-none"
      />
      <p id="pay-email-hint" className="text-xs text-brown-soft">
        {t("joinPayment.emailHint")}
      </p>
      <FormError state={state} />
      <div className="mt-4 flex flex-col items-center gap-3 lg:flex-row lg:gap-5">
        <Submit label={t("joinPayment.join")} className={`${MAIN_BUTTON} w-full lg:w-auto`} />
        {beside}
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
        className="mt-auto block w-full rounded-full bg-cream px-8 py-4 text-center text-base font-bold text-brown shadow-warm lg:mt-0 lg:w-auto lg:px-10 lg:py-3.5"
      >
        {t("joinPayment.success.cta")}
      </Link>
    </Screen>
  );
}

function RetryButton({ reference, label, className }: { reference: string; label: string; className: string }) {
  const [state, action] = useFormState(retryPayment, {});
  return (
    <form action={action}>
      <input type="hidden" name="reference" value={reference} />
      <Submit label={label} className={className} />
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
        <h1 className="mt-10 font-display text-[28px] font-bold leading-tight text-brown lg:text-[38px]">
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
                <RetryButton reference={reference} label={another} className={MAIN_BUTTON} />
                <RetryButton reference={reference} label={same} className={OUTLINE_BUTTON} />
              </>
            ) : (
              <>
                <Link href="/join" className={MAIN_BUTTON}>{another}</Link>
                <Link href="/join" className={OUTLINE_BUTTON}>{same}</Link>
              </>
            )}
          </div>
          <Help className="pt-2 text-center text-xs text-brown/60 lg:pt-0 lg:text-left lg:text-sm" />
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
