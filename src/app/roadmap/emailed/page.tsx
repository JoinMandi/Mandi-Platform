"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { Actions, CREAM_CARD, Lead, MAIN_BUTTON, OUTLINE_BUTTON, Split } from "@/components/v4/kit";

/** TP20b, "Your results are on their way" (board E): and an invitation to join. */
export default function ResultsEmailed() {
  const { t } = useTranslation("common");
  return (
    <Split title={t("roadmap.emailed.title")} line={t("roadmap.emailed.line")}>
      <h2 className="mt-2 font-display text-[22px] font-bold leading-tight text-brown lg:mt-0 lg:text-[26px]">
        {t("roadmap.emailed.moreTitle")}
      </h2>
      <p className="text-base text-brown-deep">{t("roadmap.emailed.moreLine")}</p>
      <ul className={`${CREAM_CARD} grid gap-3 p-5 lg:grid-cols-2 lg:gap-x-6 lg:gap-y-4 lg:p-6`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n} className="flex items-start gap-3 text-sm leading-snug text-brown-deep">
            <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
            <span>
              <Lead lead={t(`roadmap.emailed.point${n}Lead`)} rest={t(`roadmap.emailed.point${n}`)} />
            </span>
          </li>
        ))}
      </ul>
      <Actions>
        <Link href="/join/language" className={MAIN_BUTTON}>
          {t("roadmap.emailed.cta")}
        </Link>
        <Link href="/roadmap" className={OUTLINE_BUTTON}>
          {t("roadmap.next.back")}
        </Link>
      </Actions>
    </Split>
  );
}
