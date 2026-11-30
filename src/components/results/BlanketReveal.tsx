"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import { Logo } from "@/components/v4/kit";
import type { QuiltPatch } from "@/lib/domain/quilt";

const PATCH_MS = 45;

/**
 * TP17, the blanket reveal after the last question (boards A and J). Her
 * blanket completes patch by patch; then "Show me what it means" appears.
 * With reduced motion it is all there at once.
 */
export default function BlanketReveal({ patches, onDone }: { patches: QuiltPatch[]; onDone: () => void }) {
  const { t } = useTranslation("common");
  const [stitched, setStitched] = useState(0);
  const done = stitched >= patches.length;

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStitched(patches.length);
      return;
    }
    const timer = window.setInterval(() => {
      setStitched((n) => {
        if (n + 1 >= patches.length) window.clearInterval(timer);
        return Math.min(n + 1, patches.length);
      });
    }, PATCH_MS);
    return () => window.clearInterval(timer);
  }, [patches.length]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center bg-mandi-reveal px-6 pb-8 pt-10 text-center lg:justify-center lg:gap-[18px] lg:bg-mandi-reveal-wide lg:p-10">
      <Logo className="h-auto w-[110px]" />
      <p className="mt-6 text-[13px] font-bold uppercase tracking-[2px] text-brown-warm lg:mt-0">
        {t("questionnaire.reveal.eyebrow")}
      </p>
      <div className="mt-4 rounded-[24px] bg-cream p-4 shadow-warm-xl lg:mt-0">
        <div className="w-[275px] lg:w-[323px]">
          <Quilt patches={patches} answered={stitched} className="!max-w-none" />
        </div>
      </div>
      <h1 className="mt-6 font-display text-[27px] font-bold leading-tight text-brown lg:mt-0 lg:text-[36px]">
        {t("questionnaire.reveal.title", { count: patches.length })}
      </h1>
      <p className="mt-2 text-base text-brown lg:mt-0 lg:text-lg">{t("questionnaire.reveal.line")}</p>
      <div className="mt-auto w-full pt-8 lg:mt-0 lg:w-auto lg:pt-0" aria-live="polite">
        {done && (
          <button
            type="button"
            onClick={onDone}
            className="w-full animate-fade-in rounded-full bg-cream px-10 py-4 text-base font-bold text-brown shadow-warm-lg lg:w-auto lg:py-3.5"
          >
            {t("questionnaire.reveal.cta")}
          </button>
        )}
      </div>
    </main>
  );
}
