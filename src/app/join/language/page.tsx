"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Actions, CREAM_CARD, Lead, MAIN_BUTTON, Split } from "@/components/v4/kit";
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
 * TP27a, the language check before the paywall (board F). From here on
 * Mandi is in English or Afrikaans: Afrikaans stays selected for her,
 * everyone else starts on English. isiZulu and isiXhosa: "Coming soon".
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
    <Split title={t("join.language.title")} line={t("join.language.sub")} rightClassName="lg:gap-3 lg:px-[100px] lg:py-10">
      <div role="radiogroup" aria-label={t("join.language.title")} className="grid gap-3">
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
              className={`flex items-center justify-between gap-3 rounded-[18px] border-2 px-5 py-4 text-left text-base font-semibold transition-colors lg:py-[17px] lg:text-[17px] ${
                isSelected ? "border-coral bg-mandi-option" : "border-cream-deep bg-white hover:border-coral"
              }`}
            >
              <span>{option.name}</span>
              <span className={`text-xs font-medium lg:text-sm ${isSelected ? "text-terra-dark" : "text-brown-soft"}`}>{option.cta}</span>
            </button>
          );
        })}
        {SOON.map((language) => (
          <div
            key={language.code}
            aria-disabled="true"
            className="flex items-center justify-between gap-3 rounded-[18px] border-2 border-cream-deep bg-cream-soft px-5 py-4 text-base font-semibold text-brown-soft lg:py-[17px] lg:text-[17px]"
          >
            <span lang={language.code}>{language.name}</span>
            <span className="rounded-full bg-blush px-3 py-1 text-xs font-bold text-brown-deep">{t("join.language.comingSoon")}</span>
          </div>
        ))}
      </div>

      <p className={`${CREAM_CARD} p-4 text-sm leading-relaxed text-brown-deep lg:p-5`}>
        <Lead lead={t("join.language.cardLead")} rest={t("join.language.cardRest")} />
      </p>
      <p className="text-xs leading-relaxed text-brown-soft lg:text-sm">{t("join.language.note")}</p>

      <Actions>
        <button type="button" onClick={proceed} className={MAIN_BUTTON}>
          {t("join.language.continue")}
        </button>
      </Actions>
    </Split>
  );
}
