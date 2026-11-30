"use client";

import React from "react";
import { useTranslation } from "react-i18next";
import Quilt from "./Quilt";
import { CREAM_CARD, Logo } from "@/components/v4/kit";
import { DOMAIN_ORDER, type QuestionDomain } from "@/lib/domain/questions";
import type { QuiltPatch } from "@/lib/domain/quilt";

interface QuestionScreenProps {
  current: number;
  total: number;
  domain: QuestionDomain;
  onBack?: () => void;
  showBack: boolean;
  children: React.ReactNode;
  patches: QuiltPatch[];
  answeredCount: number;
  onQuiltTap: () => void;
  /** Save-and-exit controls, under the blanket. */
  saveControls?: React.ReactNode;
}

/**
 * TP13, Evelien's Stage 1d boards.
 * Computer (lg): main column (40 px 70 px) with Back, "12 of 56 · area", a
 * 10 px bar and the question; a 380 px side panel with her blanket so far.
 * Phone: the same column, her blanket in a cream card at the bottom.
 */
export default function QuestionScreen({
  current,
  total,
  domain,
  onBack,
  showBack,
  children,
  patches,
  answeredCount,
  onQuiltTap,
  saveControls,
}: QuestionScreenProps) {
  const { t } = useTranslation("common");
  const area = t(`questionnaire.domain.${domain}.title`);
  const counter = t("questionnaire.layout.counter", { current, total, area });
  const lastSection = domain === DOMAIN_ORDER[DOMAIN_ORDER.length - 1];
  const percentage = Math.max(0, Math.min(100, (current / total) * 100));

  return (
    <div className="min-h-[100dvh] bg-cream lg:flex">
      <main className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-5 pb-6 pt-3 lg:mx-0 lg:max-w-none lg:flex-1 lg:px-[70px] lg:py-10">
        <div className="flex items-center justify-between gap-4">
          {showBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brown hover:underline lg:text-[15px]"
            >
              <span aria-hidden>←&nbsp;</span>
              {t("questionnaire.back")}
            </button>
          ) : (
            <span className="min-h-[44px]" />
          )}
          <p className="text-right text-[13px] text-brown-soft lg:text-sm">{counter}</p>
        </div>

        <div
          role="progressbar"
          aria-label={counter}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={current}
          className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-blush lg:mt-3"
        >
          <div
            className="h-full rounded-full bg-mandi-bar transition-[width] duration-[400ms] ease-in-out"
            style={{ width: `${percentage}%` }}
          />
        </div>

        <div className="mt-[14px] flex flex-1 flex-col">{children}</div>

        {/* Phone: her blanket so far, at the bottom. */}
        <div className="mt-6 lg:hidden">
          <button
            type="button"
            onClick={onQuiltTap}
            className={`${CREAM_CARD} flex w-full items-center gap-4 px-4 py-3 text-left`}
          >
            <Quilt patches={patches} answered={answeredCount} patchPx={14} gapPx={4} pendingOutline />
            <span className="text-sm font-bold text-brown">
              {lastSection ? t("questionnaire.layout.sideAlmost") : t("questionnaire.layout.sideGrowing")}
            </span>
          </button>
          {saveControls && <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1">{saveControls}</div>}
        </div>
      </main>

      {/* Computer: the side panel. */}
      <aside className="hidden w-[380px] flex-shrink-0 flex-col items-center justify-center bg-mandi-side px-[30px] py-10 text-center lg:flex">
        <Logo className="h-auto w-[90px]" />
        <p className="mt-8 text-xs font-bold uppercase tracking-[2px] text-terra">
          {lastSection ? t("questionnaire.layout.sideAlmost") : t("questionnaire.layout.sideGrowing")}
        </p>
        <button
          type="button"
          onClick={onQuiltTap}
          aria-label={t("questionnaire.quiltHeading")}
          className="mt-5 rounded-lg"
        >
          <Quilt patches={patches} answered={answeredCount} patchPx={26} gapPx={5} pendingOutline />
        </button>
        <p className="mt-6 text-sm text-brown-soft">{t("questionnaire.layout.sidePause")}</p>
        {saveControls && <div className="mt-4 flex flex-col items-center gap-1">{saveControls}</div>}
      </aside>
    </div>
  );
}
