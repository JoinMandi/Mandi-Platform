"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { questions } from "@/lib/domain/questions";
import { symptomName } from "@/lib/domain/results";

/** A symptom's article, before it is written: its placeholder title and a way back. */
export default function ArticlePlaceholder({ questionId }: { questionId: number }) {
  const { t } = useTranslation("common");
  const question = questions.find((q) => q.id === questionId);
  const symptom = question ? symptomName(t(`questionnaire.${question.textKey}`)) : "";
  return (
    <main className="min-h-screen bg-cream">
      <div className="mx-auto flex max-w-xl flex-col gap-4 px-5 py-8 sm:px-8">
        <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} className="h-8 w-auto self-start" />
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.22em] text-terra-dark">{t("articles.eyebrow")}</p>
        <h1 className="font-display text-3xl font-bold leading-tight text-brown">
          {t("roadmap.articles.title", { symptom })}
        </h1>
        <div className="rounded-3xl bg-cream-soft p-5">
          <p className="font-semibold text-brown">{t("articles.soonTitle")}</p>
          <p className="mt-1 text-sm text-brown-soft">{t("articles.soonBody")}</p>
        </div>
        <Link href="/roadmap" className="self-start text-sm font-semibold text-terra-dark underline">
          ← {t("articles.back")}
        </Link>
      </div>
    </main>
  );
}
