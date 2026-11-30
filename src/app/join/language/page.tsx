"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { defaultJoinLanguage, type JoinLanguage } from "@/lib/domain/paywall";

const OPTIONS: { code: JoinLanguage; name: string; cta: string }[] = [
  { code: "en", name: "English", cta: "Talk to Mandi" },
  { code: "af", name: "Afrikaans", cta: "Praat met Mandi" },
];
const SOON = [
  { code: "zu", name: "isiZulu" },
  { code: "xh", name: "isiXhosa" },
];

/**
 * TP27a: the language check before the paywall. From here on Mandi is in
 * English or Afrikaans: Afrikaans stays selected for her, everyone else
 * starts on English. isiZulu and isiXhosa are shown, as "Coming soon".
 */
export default function JoinLanguagePage() {
  const router = useRouter();
  const { t, i18n } = useTranslation("common");
  const [selected, setSelected] = useState<JoinLanguage>(() => defaultJoinLanguage(i18n.language));

  useEffect(() => {
    router.prefetch("/join");
  }, [router]);

  const proceed = () => {
    try {
      localStorage.setItem("mandi-lang", selected);
    } catch {
      /* private browsing: the choice lasts for this visit */
    }
    router.push("/join");
    if (i18n.language !== selected) void i18n.changeLanguage(selected);
  };

  return (
    <main className="min-h-screen bg-cream">
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 py-5 sm:px-8 sm:py-8 lg:mx-0 lg:max-w-none lg:flex-row lg:p-0">
        <div className="lg:w-[440px] lg:flex-shrink-0 lg:bg-mandi-split lg:px-11 lg:py-10">
          <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} className="h-8 w-auto lg:h-auto lg:w-[110px]" />
          <h1 className="mt-8 max-w-md font-display text-3xl font-bold leading-tight text-brown sm:text-4xl lg:mt-10 lg:text-[38px]">
            {t("join.language.title")}
          </h1>
          <p className="mt-2 text-sm text-brown-soft lg:text-[17px] lg:font-semibold">{t("join.language.sub")}</p>
        </div>

        <div className="flex flex-1 flex-col lg:justify-center lg:px-16 lg:py-11">
          <div role="radiogroup" aria-label={t("join.language.title")} className="mt-7 grid gap-3 lg:mt-0">
            {OPTIONS.map((option) => {
              const isSelected = selected === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  lang={option.code}
                  onClick={() => setSelected(option.code)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-4 text-left text-base font-semibold transition-colors lg:rounded-[18px] lg:px-5 lg:py-[17px] lg:text-[17px] ${
                    isSelected
                      ? "border-coral bg-gradient-to-r from-cream-soft to-blush lg:bg-mandi-option"
                      : "border-cream-deep bg-white hover:border-coral"
                  }`}
                >
                  <span>{option.name}</span>
                  <span className={`text-xs font-medium lg:text-sm ${isSelected ? "text-terra-dark" : "text-brown-soft"}`}>
                    {option.cta}
                  </span>
                </button>
              );
            })}
            {SOON.map((language) => (
              <div
                key={language.code}
                aria-disabled="true"
                className="flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-cream-deep bg-cream-soft/60 px-4 py-4 text-base font-semibold text-brown-soft lg:rounded-[18px] lg:px-5 lg:py-[17px] lg:text-[17px]"
              >
                <span lang={language.code}>{language.name}</span>
                <span className="text-xs font-medium lg:text-sm">{t("join.language.comingSoon")}</span>
              </div>
            ))}
          </div>

          <p className="mt-5 text-xs leading-relaxed text-brown-soft lg:text-sm">{t("join.language.note")}</p>

          <div className="flex-1 lg:hidden" />
          <button
            type="button"
            onClick={proceed}
            className="mt-8 w-full rounded-full bg-mandi-button px-8 py-4 text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)] lg:w-auto lg:self-start lg:py-3.5"
          >
            {t("join.language.continue")}
          </button>
        </div>
      </div>
    </main>
  );
}
