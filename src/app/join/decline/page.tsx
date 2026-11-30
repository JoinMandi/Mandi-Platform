"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import NavBar from "@/components/NavBar";
import { DECLINE_REASONS, type DeclineReason } from "@/lib/domain/paywall";
import { declinePaywall } from "@/server/actions/paywall";

/**
 * TP28, "Not now". She may give a reason (one of four, never free text) or
 * skip. Either way her journey records `declined` and she goes on to Keep.
 */
export default function DeclinePage() {
  const router = useRouter();
  const { t } = useTranslation("common");
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [pending, setPending] = useState(false);

  const finish = async (withReason: DeclineReason | null) => {
    setPending(true);
    await declinePaywall(withReason).catch(() => {});
    router.push("/join/keep");
  };

  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="mx-auto max-w-md px-6 py-12">
          <h1 className="font-display text-2xl text-brown">{t("join.decline.title")}</h1>
          <p className="mt-1 text-sm text-brown-soft">{t("join.decline.body")}</p>
          <div role="radiogroup" aria-label={t("join.decline.reasonsLabel")} className="mt-5 space-y-2">
            {DECLINE_REASONS.map((code) => {
              const isSelected = reason === code;
              return (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setReason(code)}
                  className={`block w-full rounded-2xl border-2 p-4 text-left text-sm text-brown transition-colors ${
                    isSelected ? "border-coral bg-blush/40 font-semibold" : "border-transparent bg-cream-soft"
                  }`}
                >
                  {t(`join.decline.reason.${code}`)}
                </button>
              );
            })}
          </div>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              disabled={pending || reason === null}
              onClick={() => void finish(reason)}
              className="flex-1 rounded-full bg-terra-dark px-5 py-3 text-center text-sm font-semibold text-cream disabled:opacity-50"
            >
              {t("join.decline.send")}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => void finish(null)}
              className="flex-1 rounded-full border border-brown/30 px-5 py-3 text-center text-sm text-brown disabled:opacity-50"
            >
              {t("join.decline.skip")}
            </button>
          </div>
        </div>
      </main>
    </>
  );
}
