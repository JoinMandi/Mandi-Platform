"use client";

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import Quilt from "./Quilt";
import { Logo, MAIN_BUTTON } from "@/components/v4/kit";
import type { QuestionDomain } from "@/lib/domain/questions";
import type { QuiltPatch } from "@/lib/domain/quilt";

interface DomainTransitionProps {
  /** The domain she is about to enter. */
  nextDomain: QuestionDomain;
  /** The domain band she just finished. */
  completedDomain: QuestionDomain;
  patches: QuiltPatch[];
  answeredCount: number;
  onDone: () => void;
  /** "Pause, I'll come back later". Her progress is already saved. */
  onPause: () => void;
  durationMs?: number;
}

/**
 * TP14, the section break, from Evelien's Stage 1d boards. One full-width
 * screen on the soft gradient. Computer: everything centred, her blanket and
 * the "Did you know?" card side by side. Phone: logo and count at the top,
 * then one column with the buttons full width.
 */
export default function DomainTransition({
  nextDomain,
  completedDomain,
  patches,
  answeredCount,
  onDone,
  onPause,
  durationMs = 8000,
}: DomainTransitionProps) {
  const { t, i18n } = useTranslation("common");

  useEffect(() => {
    const timer = window.setTimeout(onDone, durationMs);
    return () => window.clearTimeout(timer);
  }, [onDone, durationMs]);

  const total = patches.length;
  const completedTitle = t(`questionnaire.domain.${completedDomain}.title`);
  // Board: "Next: " then the area in lower case, in English and Afrikaans.
  const lang = i18n.language?.slice(0, 2);
  const nextTitleRaw = t(`questionnaire.domain.${nextDomain}.title`);
  const nextTitle = lang === "en" || lang === "af" ? nextTitleRaw.toLocaleLowerCase(lang) : nextTitleRaw;
  // TP14: the fact is about the section she has just finished. A section
  // without one shows no card.
  const factKey = `questionnaire.facts.${completedDomain}`;
  const fact = i18n.exists(factKey, { ns: "common" }) ? t(factKey) : null;

  const blanket = (patchPx: number) => (
    <Quilt patches={patches} answered={answeredCount} patchPx={patchPx} gapPx={5} pendingOutline />
  );

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-mandi-side animate-fade-in">
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-5 py-5 lg:max-w-none lg:items-center lg:justify-center lg:gap-5 lg:px-[120px] lg:py-10 lg:text-center">
        <div className="flex items-center justify-between lg:hidden">
          <Logo className="h-auto w-[72px]" />
          <p className="text-sm font-semibold text-brown">
            {t("questionnaire.layout.count", { done: answeredCount, total })}
          </p>
        </div>

        <p className="mt-8 text-center text-[13px] font-bold uppercase tracking-[2px] text-terra lg:mt-0">
          {t("questionnaire.layout.bandDone", { area: completedTitle, done: answeredCount, total })}
        </p>
        <h2 className="mt-3 text-center font-display text-[28px] font-bold leading-tight text-brown lg:mt-0 lg:text-[38px]">
          {t("questionnaire.bandHeadline")}
        </h2>

        <div className="mt-6 flex flex-col items-center gap-6 lg:mt-0 lg:flex-row lg:gap-[72px]">
          <div className="lg:hidden">{blanket(28)}</div>
          <div className="hidden lg:block">{blanket(26)}</div>
          {fact && (
            <div className="w-full rounded-[24px] bg-[#FFFCF6] px-6 py-5 text-left shadow-[0_6px_22px_rgba(103,60,51,0.10)] lg:w-[500px] lg:px-7 lg:py-6">
              <p className="text-[13px] font-bold uppercase tracking-[2.5px] text-terra lg:text-sm">
                {t("questionnaire.didYouKnow")}
              </p>
              <p className="mt-2 text-base leading-relaxed text-brown lg:text-[19px] lg:leading-snug">
                {fact}
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-[15px] text-brown-soft lg:mt-0 lg:text-base">
          {t("questionnaire.nextArea", { area: nextTitle })}
        </p>

        <div className="mt-auto flex flex-col items-center gap-2 pt-6 lg:mt-0 lg:flex-row lg:gap-6 lg:pt-0">
          <button type="button" onClick={onDone} className={`${MAIN_BUTTON} w-full lg:w-auto`}>
            {t("questionnaire.layout.carryOn")}
          </button>
          <button
            type="button"
            onClick={onPause}
            className="min-h-[44px] text-sm font-bold text-terra-dark underline underline-offset-2 lg:text-base"
          >
            {t("questionnaire.layout.bandPause")}
          </button>
        </div>
      </div>
    </div>
  );
}
