"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import EmailResultsForm from "@/components/results/EmailResultsForm";
import { useStoredResults } from "@/components/results/useStoredResults";
import { BackLink, Logo, MAIN_BUTTON, OUTLINE_BUTTON, WHITE_CARD } from "@/components/v4/kit";

const PDF_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "zu", name: "isiZulu" },
  { code: "xh", name: "isiXhosa" },
  { code: "af", name: "Afrikaans" },
];

/**
 * TP19, "Two ways forward" (boards C and L): join, or email her results for
 * free. No price here. "Email me my results" opens TP20 (D and M).
 */
export default function TwoWaysForward() {
  const { t, i18n } = useTranslation("common");
  const { score, answers, patches, areas, joinList, inSentence } = useStoredResults();
  const [pdfLang, setPdfLang] = useState(() => (i18n.language || "en").slice(0, 2));
  const [emailOpen, setEmailOpen] = useState(false);
  const close = useCallback(() => setEmailOpen(false), []);

  if (!score) return <main className="min-h-screen bg-cream" />;

  const areaPhrase = joinList(areas.map((a) => inSentence(a.name)));
  const headline = t(`roadmap.persona.${score.persona}.headline`);

  const doctors = (
    <section className="flex flex-col gap-4 rounded-[26px] bg-mandi-dark px-6 py-7 lg:px-[34px] lg:py-[30px]">
      <span className="self-start rounded-full bg-mandi-gold px-3 py-1 text-xs font-bold uppercase tracking-[1.5px] text-brown">
        {t("roadmap.joinEyebrow")}
      </span>
      <h2 className="font-display text-[26px] font-bold leading-tight text-cream lg:text-[30px]">{t("roadmap.joinTitle")}</h2>
      <p className="text-base leading-relaxed text-peach">{t("roadmap.joinBody")}</p>
      <p className="text-base leading-relaxed text-peach">{t("roadmap.next.joinAlso")}</p>
      <Link href="/join/language" className={`${MAIN_BUTTON} mt-auto w-full lg:w-auto lg:self-start`}>
        {t("roadmap.joinCta")}
      </Link>
    </section>
  );

  const emailCard = (
    <section className={`${WHITE_CARD} flex flex-col gap-4 p-6 lg:p-7`}>
      <p className="hidden text-xs font-bold uppercase tracking-[2px] text-brown-warm lg:block">{t("roadmap.or")}</p>
      <h2 className="font-display text-[22px] font-bold leading-tight text-brown">{t("roadmap.emailTitle")}</h2>
      <ul className="space-y-2">
        {[t("roadmap.next.point1"), t("roadmap.next.point2"), t("roadmap.next.point3", { areas: areaPhrase })].map((p) => (
          <li key={p} className="flex items-start gap-3 text-sm leading-snug text-brown-deep">
            <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-brown-soft">{t("roadmap.next.onePdf")}</p>
      <fieldset>
        <legend className="text-xs font-bold text-brown">{t("roadmap.pdfLanguage")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PDF_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              aria-pressed={pdfLang === l.code}
              onClick={() => setPdfLang(l.code)}
              className={`rounded-full border-2 px-3 py-1.5 text-xs font-bold transition-colors ${
                pdfLang === l.code ? "border-coral bg-mandi-option text-brown" : "border-cream-deep bg-white text-brown-soft"
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      </fieldset>
      <button type="button" onClick={() => setEmailOpen(true)} className={`${OUTLINE_BUTTON} mt-auto w-full lg:w-auto lg:self-start`}>
        {t("roadmap.emailCta")}
      </button>
    </section>
  );

  return (
    <div className="min-h-[100dvh] bg-cream">
      <header className="bg-mandi-hero px-5 pb-7 pt-5 lg:bg-mandi-band lg:px-14 lg:py-6">
        <div className="flex items-center justify-between gap-4 lg:flex-row-reverse">
          <BackLink href="/roadmap">{t("roadmap.next.back")}</BackLink>
          <Logo className="h-8 w-auto lg:h-auto lg:w-[90px]" />
        </div>
        <h1 className="mt-5 font-display text-[27px] font-bold leading-tight text-brown lg:mt-4 lg:text-[38px]">{headline}</h1>
        <p className="mt-1 text-base font-semibold text-brown lg:text-lg">{t("roadmap.nextTitle")}</p>
      </header>

      <main className="flex flex-col gap-5 px-5 py-6 lg:grid lg:grid-cols-[1.45fr_1fr] lg:gap-7 lg:px-14 lg:py-[30px]">
        {doctors}
        <div className="flex items-center gap-3 lg:hidden" aria-hidden>
          <span className="h-px flex-1 bg-cream-deep" />
          <span className="text-xs font-bold uppercase tracking-[2px] text-brown-warm">{t("roadmap.or")}</span>
          <span className="h-px flex-1 bg-cream-deep" />
        </div>
        {emailCard}
      </main>

      {emailOpen && (
        <EmailResultsForm answers={answers} patches={patches} pdfLang={pdfLang} areas={areaPhrase} onClose={close} />
      )}
    </div>
  );
}
