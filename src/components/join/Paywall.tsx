"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import NavBar from "@/components/NavBar";
import { PaywallJoinForm } from "@/components/join/PaymentScreens";
import { markPaywallSeen } from "@/server/actions/paywall";

const MONTHS = [1, 2, 3, 4];
const BENEFITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * TP27, the paywall, in English or Afrikaans (the language check comes
 * first). Her price comes from the page (her stored price group). Opening it
 * records `paywall_seen`; the server decides whether that is a new step.
 */
export default function Paywall({ price, paystackOn }: { price: string; paystackOn: boolean }) {
  const { t } = useTranslation("common");

  useEffect(() => {
    void markPaywallSeen();
  }, []);

  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="mx-auto max-w-2xl px-6 py-12">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.25em] text-terra-dark">
            {t("join.paywall.eyebrow")}
          </p>
          <h1 className="font-display text-4xl leading-tight text-brown">{t("join.paywall.title")}</h1>
          <p className="mt-2 text-sm text-brown-soft">{t("join.paywall.sub")}</p>

          <h2 className="mb-3 mt-8 font-display text-2xl text-brown">{t("join.paywall.monthsTitle")}</h2>
          <ul className="space-y-2 rounded-3xl bg-cream-soft p-6 text-sm text-brown">
            {MONTHS.map((n) => (
              <li key={n}>{t(`join.paywall.month${n}`)}</li>
            ))}
          </ul>

          <h2 className="mb-3 mt-8 font-display text-2xl text-brown">{t("join.paywall.benefitsTitle")}</h2>
          <ul className="space-y-2 rounded-3xl bg-cream-soft p-6 text-sm text-brown">
            {BENEFITS.map((n) => (
              <li key={n} className="flex gap-2">
                <span aria-hidden>•</span>
                <span>{t(`join.paywall.benefit${n}`)}</span>
              </li>
            ))}
          </ul>

          {/* The voice-recording card: every pilot appointment is voice-recorded. */}
          <div className="mt-6 rounded-3xl bg-golden/20 p-6">
            <p className="font-semibold text-brown">{t("join.paywall.voiceTitle")}</p>
            <p className="mt-1 text-sm text-brown-deep">{t("join.paywall.voiceBody")}</p>
          </div>

          <div className="mt-8">
            <p className="font-display text-3xl text-brown">
              {t("join.paywall.price", { price })}{" "}
              <span className="text-sm text-brown-soft">{t("join.paywall.perMonth")}</span>
            </p>
            <p className="mt-1 text-sm text-brown-soft">{t("join.paywall.fee")}</p>
            {paystackOn ? (
              <PaywallJoinForm />
            ) : (
              <Link
                href="/join/pay"
                className="mt-4 inline-block rounded-full bg-terra-dark px-6 py-3 text-sm font-semibold text-cream"
              >
                {t("join.paywall.join")}
              </Link>
            )}
            <Link href="/join/decline" className="mt-3 block text-sm text-brown-soft underline-offset-2 hover:underline">
              {t("join.paywall.notNow")}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
