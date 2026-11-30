"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { languageForHost } from "@/lib/domain/site";

const LANGUAGES = [
  { code: "en", name: "English", cta: "Talk to Mandi" },
  { code: "zu", name: "isiZulu", cta: "Khuluma noMandi" },
  { code: "xh", name: "isiXhosa", cta: "Thetha noMandi" },
  { code: "af", name: "Afrikaans", cta: "Praat met Mandi" },
] as const;

export default function V4Language() {
  const router = useRouter();
  const { t, i18n } = useTranslation("common");
  const [selected, setSelected] = useState<string>("en");

  // Keep the highlighted language in step with the saved choice (the header
  // language pills set it before this screen mounts). With no saved choice,
  // praatmetmandi.co.za asks in Afrikaans with Afrikaans selected (TP07).
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("mandi-lang");
    } catch {
      /* private browsing */
    }
    const hostLanguage = saved ? null : languageForHost(window.location.host);
    if (hostLanguage) {
      setSelected(hostLanguage);
      if (i18n.language !== hostLanguage) void i18n.changeLanguage(hostLanguage);
      return;
    }
    const current = (saved || i18n.language || "en").slice(0, 2);
    if (LANGUAGES.some((language) => language.code === current)) {
      setSelected(current);
    }
  }, [i18n]);

  const save = (code: string) => {
    try {
      localStorage.setItem("mandi-lang", code);
    } catch {
      /* private browsing: the choice lasts for this visit */
    }
  };

  const choose = (code: string) => {
    setSelected(code);
    save(code);
    void i18n.changeLanguage(code);
  };

  const proceed = () => {
    save(selected);
    router.push("/");
  };

  return (
    <main className="min-h-screen bg-cream">
      {/* Phone: one column. Computer (lg): a 440 px gradient panel on the
          left, the options vertically centred on the right. */}
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 py-5 sm:px-8 sm:py-8 lg:mx-0 lg:max-w-none lg:flex-row lg:p-0">
        <div className="lg:w-[440px] lg:flex-shrink-0 lg:bg-mandi-split lg:px-11 lg:py-10">
          <Image
            src="/brand/mandi-v4-logo.png"
            alt="Mandi"
            width={586}
            height={261}
            className="h-8 w-auto self-start lg:h-auto lg:w-[110px]"
          />

          <h1 className="mt-8 max-w-md font-display text-3xl font-bold leading-tight text-brown sm:text-4xl lg:mt-10 lg:text-[38px]">
            {t("v4.language.title")}
          </h1>
          <p className="mt-2 text-sm text-brown-soft lg:text-[17px] lg:font-semibold">{t("v4.language.sub")}</p>
        </div>

        <div className="flex flex-1 flex-col lg:justify-center lg:px-[110px] lg:py-11">
          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:mt-0 lg:grid-cols-1">
            {LANGUAGES.map((language) => {
              const isSelected = selected === language.code;
              return (
                <button
                  key={language.code}
                  type="button"
                  lang={language.code}
                  aria-pressed={isSelected}
                  onClick={() => choose(language.code)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-4 text-left text-base font-semibold transition-colors lg:rounded-[18px] lg:px-5 lg:py-[17px] lg:text-[17px] ${
                    isSelected
                      ? "border-coral bg-gradient-to-r from-cream-soft to-blush lg:bg-mandi-option"
                      : "border-cream-deep bg-white hover:border-coral"
                  }`}
                >
                  <span>{language.name}</span>
                  <span className={`text-xs font-medium lg:text-sm ${isSelected ? "text-terra-dark" : "text-brown-soft"}`}>
                    {language.cta}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 lg:hidden" />
          <button
            type="button"
            onClick={proceed}
            className="mt-8 w-full rounded-full bg-mandi-button px-8 py-4 text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)] lg:w-auto lg:self-start lg:py-3.5"
          >
            {selected === "af" ? t("v4.language.continueAf") : t("v4.language.continue")}
          </button>
        </div>
      </div>
    </main>
  );
}
