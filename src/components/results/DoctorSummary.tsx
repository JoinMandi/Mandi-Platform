"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import { answerText, extremelyAnswers } from "@/lib/domain/answers";
import type { Translate } from "@/lib/domain/locale-text";
import { questions } from "@/lib/domain/questions";
import { buildQuilt } from "@/lib/domain/quilt";
import { hardestAreas, symptomName } from "@/lib/domain/results";
import type { ScoreBand } from "@/lib/types/database";

/**
 * Her blanket, the summary for her doctor and all her answers, as printed
 * from /summary. Renders props only; the page reads them from her device.
 * Every answer shows the option text she chose, in her language.
 */
export default function DoctorSummary({
  answers,
  previousAnswers,
  score,
  date,
}: {
  answers: Record<number, unknown>;
  previousAnswers: Record<number, unknown> | null;
  score: { menoScore: number; scoreBand: ScoreBand };
  date: string;
}) {
  const { t } = useTranslation("common");
  const translate: Translate = (key, vars) => t(key, vars ?? {});

  const visible = useMemo(
    () => questions.filter((q) => !q.skipCondition || !q.skipCondition(answers)),
    [answers],
  );
  const patches = useMemo(
    () => buildQuilt(visible, answers, previousAnswers),
    [visible, answers, previousAnswers],
  );
  const domains = useMemo(() => hardestAreas(answers), [answers]);
  const extremely = extremelyAnswers(answers).map((q) =>
    symptomName(t(`questionnaire.${q.textKey}`)),
  );

  return (
    <>
      {/* Page 1 — blanket and score */}
      <section className="mt-8">
        <h1 className="font-display text-4xl text-brown">My Mandi blanket</h1>
        <div className="mt-6 flex flex-col gap-8 sm:flex-row sm:items-start">
          <div className="sm:w-1/2">
            <Quilt patches={patches} answered={patches.length} variant="full" reveal />
          </div>
          <div className="sm:w-1/2">
            <p className="text-[11px] uppercase tracking-[0.2em] text-brown/50 font-semibold">
              MenoScore
            </p>
            <p className="font-display text-6xl text-terra leading-none">{score.menoScore}</p>
            <p className="mt-2 text-sm font-semibold text-brown">
              {t(`roadmap.band.${score.scoreBand}.label`)}
            </p>
            <p className="mt-2 text-sm text-brown/70">
              Not a diagnosis. A good place to start a conversation.
            </p>
            <p className="mt-5 text-[11px] uppercase tracking-[0.2em] text-brown/50 font-semibold">
              Where it presses hardest
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {domains.map((d) => (
                <li key={d.domain} className="flex justify-between gap-3">
                  <span>{t(`questionnaire.domain.${d.domain}.title`)}</span>
                  <span className="font-semibold text-terra">{d.percent}%</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-6 text-xs text-brown/60">
          One patch for every answer. Darker patches are where symptoms weigh
          more. When you answer again, patches that improve turn golden.
        </p>
      </section>

      {/* Page 2 — for the doctor */}
      <section className="mt-12 print:break-before-page">
        <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
          For your doctor
        </p>
        <h2 className="mt-1 font-display text-3xl text-brown">Summary for my doctor</h2>
        <p className="mt-2 text-sm text-brown/70">
          Prepared with Mandi&apos;s 56-question menopause check-in on {date}.
          Self-reported; not a diagnosis.
        </p>
        <div className="mt-5 space-y-3 text-sm">
          <p>
            <span className="font-semibold">MenoScore {score.menoScore}</span>
            {" · "}
            {t(`roadmap.band.${score.scoreBand}.label`)}
          </p>
          <p>
            <span className="font-semibold">Hardest areas: </span>
            {domains
              .map((d) => `${t(`questionnaire.domain.${d.domain}.title`)} ${d.percent}%`)
              .join(", ")}
          </p>
          {extremely.length > 0 && (
            <p data-testid="extremely">
              <span className="font-semibold">{t("pdf.doctor.extremely")}: </span>
              {extremely.join(", ")}
            </p>
          )}
          <p className="text-brown/70">Full answers are listed on the last page.</p>
        </div>
      </section>

      {/* Page 3 — all answers */}
      <section className="mt-12 print:break-before-page">
        <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
          All 56 answers
        </p>
        <h2 className="mt-1 font-display text-3xl text-brown">What I shared</h2>
        <dl className="mt-4 space-y-2 text-sm">
          {visible.map((q) => (
            <div key={q.id} className="border-b border-cream-deep/50 pb-2">
              <dt className="text-brown/70">
                {q.id}. {t(`questionnaire.${q.textKey}`)}
              </dt>
              <dd className="font-medium text-brown">
                {answerText(q, answers[q.id], translate)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
