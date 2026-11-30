"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { Actions, CREAM_CARD, MAIN_BUTTON, OUTLINE_BUTTON, Split } from "@/components/v4/kit";

/** TP29, what she keeps after "Not now" (board I), and the way back in. */
export default function KeepPage() {
  const { t } = useTranslation("common");
  return (
    <Split title={t("join.keep.title")}>
      <p className="text-base text-brown-deep lg:text-lg">
        <span className="lg:hidden">{t("join.keep.bodyPhone")}</span>
        <span className="hidden lg:inline">{t("join.keep.bodyComputer")}</span>
      </p>
      <ul className={`${CREAM_CARD} space-y-3 p-5 lg:p-6`}>
        {[1, 2, 3].map((n) => (
          <li key={n} className="flex items-start gap-3 text-base font-semibold text-brown">
            <span aria-hidden className="mt-2 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
            <span>{t(`join.keep.have${n}`)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-brown-soft">{t("join.keep.changeMind")}</p>
      <Actions>
        <Link href="/roadmap" className={MAIN_BUTTON}>
          {t("join.keep.back")}
        </Link>
        <Link href="/summary" className={OUTLINE_BUTTON}>
          {t("join.keep.download")}
        </Link>
      </Actions>
    </Split>
  );
}
