"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useMemberT } from "@/components/member/MemberText";
import i18n, { LANG_STORAGE_KEY } from "@/lib/i18n";
import { setMemberLanguage } from "@/server/actions/member";

/**
 * TP64b: English and Afrikaans. Saved on her account (the member area and
 * her next emails follow it), and in this browser so the rest of the site
 * follows too.
 */
export default function LanguageSwitch({ current }: { current: "en" | "af" }) {
  const t = useMemberT();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const choose = (lang: "en" | "af") => {
    if (lang === current || pending) return;
    setFailed(false);
    start(async () => {
      const result = await setMemberLanguage(lang);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      } catch {
        /* private browsing: the account still has it */
      }
      void i18n.changeLanguage(lang);
      router.refresh();
    });
  };

  const pill = (lang: "en" | "af", label: string) => {
    const on = lang === current;
    return (
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() => choose(lang)}
        className={`rounded-full px-4 py-[6px] text-[13px] font-bold text-brown ${
          on ? "border-2 border-[#F47B4C] bg-mandi-bar" : "border-2 border-cream-deep bg-white"
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {pill("en", t("me.english"))}
        {pill("af", t("me.afrikaans"))}
      </div>
      <p className="text-xs text-brown-soft">{t("me.comingSoon")}</p>
      {failed && (
        <p role="alert" className="text-xs font-semibold text-terra">
          {t("me.languageError")}
        </p>
      )}
    </div>
  );
}
