"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { PaywallJoinForm } from "@/components/join/PaymentScreens";
import { BackLink, Lead, Logo, MAIN_BUTTON, TickBox, WHITE_CARD } from "@/components/v4/kit";
import { markPaywallSeen } from "@/server/actions/paywall";

const STEPS = [1, 2, 3, 4];
const BENEFITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function StepNumber({ n }: { n: number }) {
  return (
    <span aria-hidden className="relative z-10 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-mandi-button text-sm font-bold text-brown shadow-warm">
      {n}
    </span>
  );
}

function Microphone() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="flex-shrink-0 text-terra">
      <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="2" fill="none" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/**
 * TP27, the paywall (boards G and N), in English or Afrikaans (the language
 * check comes first). Her price comes from the page (her stored price group).
 * Opening it records `paywall_seen`; the server decides whether that is a
 * new step.
 */
export default function Paywall({ price, paystackOn }: { price: string; paystackOn: boolean }) {
  const { t } = useTranslation("common");

  useEffect(() => {
    void markPaywallSeen();
  }, []);

  const notNow = (
    <Link href="/join/decline" className="py-2 text-base font-bold text-brown underline-offset-2 hover:underline">
      {t("join.paywall.notNow")}
    </Link>
  );

  return (
    <div className="min-h-[100dvh] bg-cream">
      <header className="bg-mandi-hero px-5 pb-7 pt-5 lg:bg-mandi-band lg:px-12 lg:pb-6 lg:pt-5">
        <div className="flex items-center justify-between gap-4">
          <Logo className="h-8 w-auto lg:h-auto lg:w-[90px]" />
          <BackLink href="/roadmap">{t("join.paywall.back")}</BackLink>
        </div>
        <p className="mt-6 text-[13px] font-bold uppercase tracking-[2px] text-brown-warm lg:mt-5">{t("join.paywall.eyebrow")}</p>
        <h1 className="mt-2 max-w-[820px] font-display text-[27px] font-bold leading-tight text-brown lg:text-[34px]">
          {t("join.paywall.title")}
        </h1>
        <p className="mt-2 max-w-[820px] text-[15px] font-semibold text-brown">{t("join.paywall.sub")}</p>

        {/* Computer: the four months in a row, joined by a cream line. */}
        <div className="relative mt-6 hidden lg:block">
          <h2 className="sr-only font-sans font-bold">{t("join.paywall.monthsTitle")}</h2>
          {/* From the first circle to the last: the fourth column starts 3 × (column + 24 px gap) in. */}
          <span
            aria-hidden
            className="absolute left-[18px] top-[17px] h-[3px] rounded-full bg-cream/80"
            style={{ right: "calc((100% - 72px) / 4 - 18px)" }}
          />
          <ol className="relative grid grid-cols-4 gap-6">
            {STEPS.map((n) => (
              <li key={n} className="flex flex-col gap-2">
                <StepNumber n={n} />
                <p className="text-sm font-bold text-brown">{t(`join.paywall.step${n}Title`)}</p>
                <p className="text-sm text-brown-deep">{t(`join.paywall.step${n}`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <main className="grid gap-5 px-5 py-6 lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-x-[30px] lg:gap-y-4 lg:px-12 lg:py-5">
        {/* Phone: the four months in a card, joined by a vertical line. */}
        <section className={`${WHITE_CARD} relative p-5 lg:hidden`}>
          <h2 className="font-sans text-base font-bold text-brown">{t("join.paywall.monthsTitle")}</h2>
          <span aria-hidden className="absolute bottom-12 left-[37px] top-[72px] w-1 rounded-full bg-[linear-gradient(180deg,#FFC94F,#F47B4C)]" />
          <ol className="relative mt-4 space-y-5">
            {STEPS.map((n) => (
              <li key={n} className="flex gap-4">
                <StepNumber n={n} />
                <div>
                  <p className="text-sm font-bold text-brown">{t(`join.paywall.step${n}Title`)}</p>
                  <p className="text-sm text-brown-deep">{t(`join.paywall.step${n}`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="lg:col-start-1 lg:row-span-4 lg:row-start-1">
          <h2 className="font-sans text-[17px] font-bold text-brown">{t("join.paywall.benefitsTitle")}</h2>
          <ul className="mt-3 grid gap-3 lg:grid-cols-2 lg:gap-x-6">
            {BENEFITS.map((n) => (
              <li key={n} className="flex gap-3 text-sm leading-snug text-brown-deep">
                <TickBox />
                <span>{t(`join.paywall.benefit${n}`)}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* The voice-recording card: every pilot appointment is voice-recorded. */}
        <section className="flex gap-3 rounded-[18px] border-2 border-cream-deep bg-white p-5 lg:col-start-2 lg:row-start-3">
          <Microphone />
          <div>
            <p className="font-bold text-brown">{t("join.paywall.voiceTitle")}</p>
            <p className="mt-1 text-sm leading-relaxed text-brown-deep">{t("join.paywall.voiceBody")}</p>
          </div>
        </section>

        <section className="rounded-[22px] bg-mandi-dark px-[22px] py-[18px] lg:col-start-2 lg:row-start-1">
          <p>
            <span className="font-display text-[38px] font-bold leading-none text-[#FFF5E6]">{t("join.paywall.price", { price })}</span>{" "}
            <span className="text-[15px] text-peach">{t("join.paywall.perMonth")}</span>
          </p>
          <p className="mt-1 text-[13px] text-peach">{t("join.paywall.noContract")}</p>
        </section>

        <p className="text-sm leading-relaxed text-brown-deep lg:col-start-2 lg:row-start-2">
          <Lead lead={t("join.paywall.feeLead")} rest={t("join.paywall.feeRest")} />
        </p>

        <div className="lg:col-start-2 lg:row-start-4">
          {paystackOn ? (
            <PaywallJoinForm beside={notNow} />
          ) : (
            <div className="flex flex-col items-center gap-3 lg:flex-row lg:gap-5">
              <Link href="/join/pay" className={`${MAIN_BUTTON} w-full lg:w-auto`}>
                {t("join.paywall.join")}
              </Link>
              {notNow}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
