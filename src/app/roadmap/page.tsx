"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import ScoreRing from "@/components/results/ScoreRing";
import { useStoredResults, type ResultArea } from "@/components/results/useStoredResults";
import { CREAM_CARD, Chevron, Logo, MAIN_BUTTON, WHITE_CARD } from "@/components/v4/kit";
import { articlePath } from "@/lib/domain/results";
import { syncAnswers } from "@/lib/answer-sync";
import { ensureConsentSynced } from "@/lib/pending-consent";
import { acceptV4Consent } from "@/server/actions/consent";
import { completeRun, saveRunAnswer } from "@/server/actions/questionnaire-run";

/**
 * She may have finished the questions without signal: once she is online
 * here, her last answers and the run's completion go up (C1 first).
 */
function syncLeftoverAnswers() {
  return syncAnswers(
    localStorage,
    () => {
      try {
        return JSON.parse(localStorage.getItem("mandi-answers") ?? "{}") as Record<string, unknown>;
      } catch {
        return {};
      }
    },
    {
      online: () => navigator.onLine,
      consentReady: () => ensureConsentSynced(localStorage, acceptV4Consent),
      runToken: async () => null,
      saveAnswer: saveRunAnswer,
      completeRun,
    },
  );
}

function ArticleLinks({ area }: { area: ResultArea }) {
  const { t } = useTranslation("common");
  if (area.extreme.length === 0) return null;
  return (
    <ul className="mt-2 space-y-2">
      {area.extreme.map((s) => (
        <li key={s.id}>
          <Link
            href={articlePath(s.id)}
            className="flex items-center justify-between gap-2 rounded-full border border-cream-deep bg-white px-4 py-2 text-[13px] font-semibold text-brown hover:border-coral"
          >
            <span>{t("roadmap.articles.title", { symptom: s.name })}</span>
            <Chevron />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ExtremeLine({
  area,
  joinList,
  inSentence,
}: {
  area: ResultArea;
  joinList: (x: string[]) => string;
  inSentence: (x: string) => string;
}) {
  const { t } = useTranslation("common");
  if (area.extreme.length === 0) return null;
  const names = area.extreme.map((s) => inSentence(s.name));
  return <p className="mt-3 text-[12.5px] leading-snug text-brown-soft">{t("roadmap.results.extremeLine", { symptoms: joinList(names) })}</p>;
}

function Bar({ percent, className = "h-3" }: { percent: number; className?: string }) {
  return (
    <div className={`mt-2 overflow-hidden rounded-full bg-blush ${className}`}>
      <div className="h-full rounded-full bg-mandi-button" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Safety({ selfHarm, colleen }: { selfHarm: boolean; colleen: boolean }) {
  const { t } = useTranslation("common");
  return (
    <>
      {/* Safety flags: the copy is clinically frozen; only the wrapper changed. */}
      {selfHarm && (
        <div className="rounded-[20px] bg-brown px-6 py-5 text-cream">
          <p className="font-bold">{t("roadmap.safety.selfHarm.title")}</p>
          <p className="mt-1 text-sm leading-relaxed">{t("roadmap.safety.selfHarm.body")}</p>
          <a href={t("roadmap.safety.selfHarm.sadagLink")} className="mt-3 inline-block rounded-full bg-cream px-5 py-2.5 text-sm font-bold text-brown">
            {t("roadmap.safety.selfHarm.sadag")}
          </a>
        </div>
      )}
      {colleen && (
        <div className="rounded-[20px] border border-golden bg-golden/20 px-6 py-5">
          <p className="font-bold text-brown">{t("roadmap.safety.colleen.title")}</p>
          <p className="mt-1 text-sm leading-relaxed text-brown-deep">{t("roadmap.safety.colleen.body")}</p>
        </div>
      )}
    </>
  );
}

function SummaryCards({ phone }: { phone?: boolean }) {
  const { t } = useTranslation("common");
  const cards = [
    { href: "/summary", title: t("roadmap.doctorSummaryTitle"), body: t("roadmap.doctorSummaryBody"), icon: "M4 3h8l4 4v10H4z M12 3v4h4" },
    { href: "/summary#guidance", title: t("roadmap.guidanceTitle"), body: t("roadmap.guidanceBody"), icon: "M3 5h14v9H8l-4 3v-3H3z" },
  ];
  if (phone) {
    return (
      <div className="space-y-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className={`${CREAM_CARD} flex items-center gap-3 p-4`}>
            <span aria-hidden className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-white">
              <svg width="20" height="20" viewBox="0 0 20 20" className="text-terra">
                <path d={c.icon} stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="flex-1">
              <span className="block text-sm font-bold text-brown">{c.title}</span>
              <span className="mt-0.5 block text-xs leading-snug text-brown-soft">{c.body}</span>
            </span>
            <span className="text-sm font-bold text-terra">{t("roadmap.view")}</span>
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-4">
      {cards.map((c) => (
        <Link key={c.href} href={c.href} className={`${CREAM_CARD} block p-5`}>
          <span className="block text-base font-bold text-brown">{c.title}</span>
          <span className="mt-1 block text-sm leading-snug text-brown-soft">{c.body}</span>
          <span className="mt-3 inline-block text-sm font-bold text-terra">{t("roadmap.view")} →</span>
        </Link>
      ))}
    </div>
  );
}

/** TP18, her results (boards B and K). */
export default function RoadmapPage() {
  const { t } = useTranslation("common");
  const { score, patches, areas, date, joinList, inSentence } = useStoredResults();
  const [open, setOpen] = useState(0);

  useEffect(() => {
    const sync = () => void syncLeftoverAnswers();
    sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, []);

  if (!score) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-cream">
        <p className="text-sm text-brown-soft">…</p>
      </main>
    );
  }

  const headline = t(`roadmap.persona.${score.persona}.headline`);
  const bandLine = t(`roadmap.band.${score.scoreBand}.line`);
  const next = (
    <Link href="/roadmap/next" className={`${MAIN_BUTTON} w-full lg:w-auto lg:self-start`}>
      {t("roadmap.nextTitle")}
    </Link>
  );

  return (
    <div className="min-h-[100dvh] bg-cream">
      {/* ── Phone (below 1024 px): board K ── */}
      <main className="flex min-h-[100dvh] flex-col gap-5 px-5 pb-8 pt-5 lg:hidden">
        <div className="flex items-center justify-between">
          <Logo className="h-8 w-auto" />
          <span className="text-xs font-semibold text-brown-soft">{date}</span>
        </div>
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[2px] text-brown-warm">{t("roadmap.topEyebrow")}</p>
          <h1 className="mt-1 font-display text-[27px] font-bold leading-tight text-brown">{headline}</h1>
        </div>
        <div className="flex items-center gap-4">
          <ScoreRing score={score.menoScore} label={t("roadmap.menoScore")} size={96} inner={76} arc="#F47B4C" track="#FBE3CC" numberClass="text-[28px]" />
          <p className="text-sm leading-snug text-brown-deep">{bandLine}</p>
        </div>

        <Safety selfHarm={score.selfHarmFlag} colleen={score.colleenFlag} />

        {areas.length > 0 && (
          <section className={`${WHITE_CARD} p-5`}>
            <h2 className="text-base font-bold text-brown">{t("roadmap.topTitle")}</h2>
            <div className="mt-3 divide-y divide-cream-deep">
              {areas.map((area, i) => (
                <div key={area.domain} className="py-3 first:pt-0 last:pb-0">
                  {open === i ? (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-sans text-[15px] font-bold text-brown">{area.name}</h3>
                        <span className="text-sm font-bold text-terra-dark">{area.percent}%</span>
                      </div>
                      <Bar percent={area.percent} />
                      {area.extreme.length > 0 && (
                        <div className={`${CREAM_CARD} mt-3 p-3`}>
                          <ExtremeLine area={area} joinList={joinList} inSentence={inSentence} />
                          <ArticleLinks area={area} />
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={false}
                      onClick={() => setOpen(i)}
                      className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-brown"
                    >
                      <span>{t("roadmap.results.moreAbout", { area: inSentence(area.name) })}</span>
                      <span className="flex items-center gap-2 text-terra-dark">
                        {area.percent}% <Chevron />
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <SummaryCards phone />
        <div className="mt-auto pt-2">{next}</div>
      </main>

      {/* ── Computer (1024 px and wider): board B ── */}
      <main className="hidden min-h-[100dvh] lg:flex">
        <aside className="flex w-[440px] flex-shrink-0 flex-col gap-5 bg-mandi-split px-9 py-10">
          <Logo className="h-auto w-[110px]" />
          <p className="text-[13px] font-bold uppercase tracking-[2px] text-brown-warm">{t("roadmap.results.eyebrow", { date })}</p>
          <h1 className="font-display text-[32px] font-bold leading-tight text-brown">{headline}</h1>
          <div className="flex items-center gap-4">
            <ScoreRing
              score={score.menoScore}
              label={t("roadmap.menoScore")}
              size={112}
              inner={88}
              arc="#673C33"
              track="rgba(255,251,243,.6)"
              numberClass="text-[32px]"
            />
            <p className="text-sm leading-snug text-brown">{bandLine}</p>
          </div>
          {patches.length > 0 && (
            <div className="w-[197px]" role="img" aria-label={t("roadmap.results.blanketAlt")}>
              <Quilt patches={patches} answered={patches.length} className="!max-w-none" />
            </div>
          )}
        </aside>

        <div className="flex flex-1 flex-col gap-5 px-11 py-8">
          <h2 className="font-sans text-[13px] font-bold uppercase tracking-[2px] text-terra">{t("roadmap.results.areasTitle")}</h2>
          <Safety selfHarm={score.selfHarmFlag} colleen={score.colleenFlag} />
          <div className="grid grid-cols-3 gap-4">
            {areas.map((area) => (
              <section key={area.domain} className={`${WHITE_CARD} p-5`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-sans text-[15px] font-bold leading-snug text-brown">{area.name}</h3>
                  <span className="text-sm font-bold text-terra-dark">{area.percent}%</span>
                </div>
                <Bar percent={area.percent} />
                <ExtremeLine area={area} joinList={joinList} inSentence={inSentence} />
                <ArticleLinks area={area} />
              </section>
            ))}
          </div>
          <SummaryCards />
          {next}
        </div>
      </main>
    </div>
  );
}
