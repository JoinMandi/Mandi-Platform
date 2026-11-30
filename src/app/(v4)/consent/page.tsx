"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { acceptV4Consent } from "@/server/actions/consent";
import { consentOutcome, savePendingConsent } from "@/lib/pending-consent";
import type { ConsentResult } from "@/lib/types/models";

function Tick() {
  return (
    <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true" className="text-brown">
      <path d="M2 6.5l2.5 2.5L10 3" stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-relaxed text-brown lg:text-base">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-terra-dark peer-focus-visible:ring-offset-2 ${
          checked ? "border-0 bg-mandi-button" : "border-cream-deep bg-white"
        }`}
      >
        {checked && <Tick />}
      </span>
      <span>{children}</span>
    </label>
  );
}

/** A consent point with its opening words in bold. The lead is a prefix of
 *  the point, so the text she reads (and the consent hash) is unchanged. */
function Fact({ text, lead }: { text: string; lead: string }) {
  if (!lead || !text.startsWith(lead)) return <>{text}</>;
  return (
    <>
      <strong className="font-bold text-brown">{lead}</strong>
      {text.slice(lead.length)}
    </>
  );
}

export default function V4Consent() {
  const router = useRouter();
  const { t } = useTranslation("common");
  const [age, setAge] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // Load the questionnaire ahead of time so she can still move on to it if
  // she loses signal here; C1 then waits on the device (see begin()).
  useEffect(() => {
    router.prefetch("/questionnaire");
  }, [router]);

  const begin = async () => {
    if (!age || !agreed) return;
    setPending(true);
    setSaveFailed(false);
    const lang = localStorage.getItem("mandi-lang");

    // Offline: don't call the server. A failed call would also drop the
    // preloaded questionnaire, and C1 is sent later anyway.
    const online = navigator.onLine;
    let result: ConsentResult | null = null;
    if (online) {
      try {
        result = await acceptV4Consent(lang);
      } catch {
        result = null; // the call never reached the server
      }
    }

    const outcome = consentOutcome(online, result);
    if (outcome === "error") {
      // C1 must be stored before any answer leaves the device.
      setSaveFailed(true);
      setPending(false);
      return;
    }
    if (outcome === "pending") {
      savePendingConsent(localStorage, lang);
    } else if (result?.ok && result.sessionId) {
      localStorage.setItem("mandi-session", result.sessionId);
    }
    localStorage.setItem("mandi-consent", new Date().toISOString());
    router.push("/questionnaire");
  };

  return (
    <main className="min-h-screen bg-cream lg:flex">
      {/* Phone: gradient header over one column. Computer (lg): the same
          split as /language — 440 px panel left, content centred right. */}
      <header className="relative overflow-hidden bg-mandi-hero px-5 py-6 sm:px-10 lg:w-[440px] lg:flex-shrink-0 lg:bg-mandi-split lg:px-11 lg:py-10">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-white/30 blur-3xl lg:hidden" />
        <div className="relative mx-auto max-w-6xl lg:mx-0">
          <Image
            src="/brand/mandi-v4-logo.png"
            alt="Mandi"
            width={586}
            height={261}
            className="h-8 w-auto lg:h-auto lg:w-[110px]"
          />
          <h1 className="mt-5 max-w-2xl font-display text-2xl font-bold leading-tight text-brown sm:text-4xl lg:mt-10 lg:text-[38px]">
            {t("v4.consent.title")}
          </h1>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 sm:px-10 lg:mx-0 lg:flex lg:max-w-none lg:flex-1 lg:flex-col lg:justify-center lg:gap-6 lg:px-16 lg:py-11">
        <div className="flex flex-col gap-5">
          <p className="max-w-2xl text-sm leading-relaxed text-brown-deep sm:text-base">
            {t("v4.consent.body")}
          </p>
          <div className="rounded-3xl bg-mandi-card p-5 sm:p-6">
            <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-4 lg:space-y-0">
              {[1, 2, 3, 4].map((n) => (
                <li key={n} className="flex items-start gap-3 text-sm leading-relaxed text-brown-soft">
                  <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
                  <span>
                    <Fact text={t(`v4.consent.fact${n}`)} lead={t(`v4.consent.fact${n}Lead`)} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Link href="/privacy" className="text-sm font-semibold text-brown underline lg:text-[15px]">
            {t("v4.consent.privacy")}
          </Link>
        </div>

        <div className="flex flex-col gap-5">
          <Check checked={age} onChange={setAge}>
            {t("v4.consent.age")}
          </Check>
          <Check checked={agreed} onChange={setAgreed}>
            {t("v4.consent.agree")}
          </Check>
          <button
            type="button"
            className="mt-2 w-full rounded-full bg-mandi-button px-8 py-4 text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)] disabled:opacity-50 lg:w-auto lg:self-start lg:py-3.5"
            disabled={!age || !agreed || pending}
            onClick={() => void begin()}
          >
            {t("v4.consent.continue")}
          </button>
          {saveFailed && (
            <p role="alert" className="text-center text-sm font-semibold text-brown lg:text-left">
              {t("v4.consent.saveError")}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
