"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";

const LIST = "mt-2 list-disc space-y-1 pl-5 text-sm text-brown/80";
const H3 = "mt-6 font-sans font-bold text-lg text-brown";

/**
 * Guidance for the conversation with her doctor, on its own page with its
 * own print. Her doctor summary and answers are at /summary. The copy is
 * the emailed PDF's (pdf.guidance, pdf.asks), so both say the same.
 */
export default function SummaryGuidancePage() {
  const { t } = useTranslation("common");
  const items = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => <li key={i}>{t(`${prefix}${i + 1}`)}</li>);

  return (
    <main className="bg-white text-brown">
      <div className="mx-auto max-w-3xl px-8 py-10 print:px-0 print:py-0">
        <div className="mb-6 flex items-center justify-between print:hidden">
          <Link href="/roadmap" className="link-warm text-sm text-terra">
            {t("summary.back")}
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full bg-terra px-5 py-2.5 text-sm font-semibold text-cream"
          >
            {t("summary.printGuidance")}
          </button>
        </div>

        <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
          {t("summary.brandLine")}
        </p>

        <section id="guidance" className="mt-8">
          <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
            {t("summary.guidanceEyebrow")}
          </p>
          <h1 className="mt-1 font-sans font-bold text-3xl text-brown">{t("pdf.guidance.title")}</h1>
          <p className="mt-2 text-sm text-brown/70">{t("pdf.guidance.intro")}</p>

          <h2 className={H3}>{t("pdf.guidance.bringTitle")}</h2>
          <ul className={LIST}>{items("pdf.guidance.bring", 4)}</ul>

          <h2 className={H3}>{t("pdf.guidance.sayTitle")}</h2>
          <ul className={LIST}>{items("pdf.guidance.say", 3)}</ul>

          <h2 className={H3}>{t("pdf.guidance.askTitle")}</h2>
          <ul className={LIST}>{items("pdf.guidance.ask", 5)}</ul>

          <div className="mt-6 rounded-2xl border-l-4 border-terra bg-cream-soft p-4 text-sm">
            <p className="font-semibold">{t("pdf.asks.notRightTitle")}</p>
            <p className="mt-1 text-brown/75">{t("pdf.asks.notRightBody")}</p>
          </div>
        </section>

        <p className="mt-10 text-xs text-brown/50">{t("summary.footer")}</p>
      </div>
    </main>
  );
}
