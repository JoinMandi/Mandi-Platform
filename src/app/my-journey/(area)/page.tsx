import Link from "next/link";
import { Logo } from "@/components/v4/kit";
import {
  M_CREAM,
  M_LABEL,
  M_OUTLINE,
  M_PILL,
  M_WHITE,
  MemberBlanket,
  MemberShell,
} from "@/components/member/kit";
import { LESSON_COUNT } from "@/lib/domain/lessons";
import { BOOKING_OPENS, type StageCard } from "@/lib/domain/member";
import { dayMonth, greetingFor, longDate, shortDate } from "@/lib/domain/member-dates";
import { whatsAppLink } from "@/lib/domain/joining";
import type { Translate } from "@/lib/domain/locale-text";
import { homeScreen, requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function stageText(card: StageCard, t: Translate, lang: "en" | "af") {
  if (card.kind === "finding") {
    return { title: t("member.home.findingTitle"), line: t("member.home.findingLine") };
  }
  return {
    title: card.town
      ? t("member.home.matchedTitle", { doctor: card.doctor, town: card.town })
      : t("member.home.matchedTitleNoTown", { doctor: card.doctor }),
    line: t("member.home.matchedLine", { date: dayMonth(BOOKING_OPENS, lang) }),
  };
}

/** TP24, Home: greeting by SAST time, her stage card, blanket, diary and Menopause 101. */
export default async function MemberHome() {
  const m = await requireMember("/my-journey");
  const now = new Date();
  const t = memberTranslator(m.lang);
  const { card, latest, streak, lessons, whatsApp } = await homeScreen(m, now);

  const greeting = t(`member.home.greeting.${greetingFor(now)}`);
  const today = longDate(now, m.lang);
  const stage = card ? stageText(card, t, m.lang) : null;
  const streakLine =
    streak === 0 ? t("member.home.noStreak") : streak === 1 ? t("member.home.streakOne") : t("member.home.streakMany", { count: streak });
  const lessonN = lessons.current.n;
  const scoreDate = latest ? shortDate(latest.at, m.lang) : null;
  const blanketLabel = t("member.blanket.alt");

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      {/* ── Phone ── */}
      <div className="lg:hidden">
        <header className="bg-mandi-hero px-[22px] pb-5 pt-5">
          <div className="flex items-center justify-between">
            <Logo className="h-auto w-[72px]" />
            <span className="rounded-full bg-[#FFF5DA] px-[10px] py-[5px] text-xs font-bold text-brown">{t("member.home.member")}</span>
          </div>
          <h1 className="mt-4 text-[26px] font-bold leading-tight text-brown">{greeting}</h1>
          <p className="text-sm font-semibold text-brown">{today}</p>
        </header>

        <div className="flex flex-col gap-3 px-4 pt-4">
          {stage && (
            <section className="rounded-[20px] bg-mandi-dark px-4 py-[14px]">
              <p className="text-[13px] font-bold tracking-[1px] text-[#FFE7CC]">{t("member.home.stageLabel")}</p>
              <p className="mt-1 text-base font-bold text-[#FFF5E6]">{stage.title}</p>
              <p className="mt-0.5 text-[13px] text-[#FFE7CC]">{stage.line}</p>
            </section>
          )}

          <Link href="/my-journey/blanket" className={`${M_CREAM} flex items-center gap-4`}>
            {latest ? (
              <MemberBlanket answers={latest.answers} golden={latest.golden} patchPx={9} gapPx={2} label={blanketLabel} />
            ) : null}
            <div>
              <p className="text-base font-bold text-brown">{t("member.home.blanketTitle")}</p>
              <p className="text-[13px] text-brown-deep">
                {latest ? t("member.home.blanketLine", { score: latest.score, date: scoreDate! }) : t("member.home.noBlanket")}
              </p>
            </div>
          </Link>

          <section className={M_WHITE}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-brown">{t("member.home.diaryTitle")}</h2>
              <Link href="/my-journey/diary" className={M_PILL}>
                {t("member.home.diaryPill")}
              </Link>
            </div>
            <p className="mt-1 text-[13px] text-brown-soft">{streakLine}</p>
          </section>

          <section className={M_WHITE}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-brown">{t("member.home.learnTitle")}</h2>
              <Link href={`/my-journey/learn#${lessons.current.id}`} className={M_PILL}>
                {t("member.home.lessonPill", { n: lessonN })}
              </Link>
            </div>
            <p className="mt-1 text-[13px] text-brown-soft">{t("member.home.lessonsDone", { done: lessons.done })}</p>
          </section>

          {whatsApp && (
            <a
              href={whatsAppLink(whatsApp, "")}
              className="py-2 text-center text-[13px] font-semibold text-terra hover:text-[#8A2F15]"
            >
              {t("member.home.whatsapp")}
            </a>
          )}
        </div>
      </div>

      {/* ── Computer ── */}
      <div className="hidden flex-col gap-4 lg:flex">
        <header className="flex items-center justify-between gap-6 rounded-[24px] bg-mandi-band px-7 py-6">
          <div>
            <h1 className="text-[32px] font-bold leading-tight text-brown">{greeting}</h1>
            <p className="text-[15px] font-semibold text-brown">{today}</p>
          </div>
          {stage && (
            <div className="max-w-[380px] rounded-[18px] bg-cream px-[18px] py-[14px]">
              <p className={M_LABEL}>{t("member.home.stageLabel")}</p>
              <p className="mt-1 text-base font-bold text-brown">{stage.title}</p>
              <p className="text-[13px] text-brown-deep">{stage.line}</p>
            </div>
          )}
        </header>

        <div className="grid grid-cols-3 gap-[18px]">
          <section className={`${M_WHITE} row-span-2 flex flex-col items-start gap-3`}>
            <p className={M_LABEL}>{t("member.home.sectionBlanket")}</p>
            {latest ? (
              <>
                <MemberBlanket answers={latest.answers} golden={latest.golden} patchPx={22} gapPx={4} frame="computer" label={blanketLabel} />
                <div>
                  <p className="text-[26px] font-bold leading-none text-brown">{latest.score}</p>
                  <p className="mt-1 text-[13px] text-brown-soft">{t("member.home.scoreDate", { date: scoreDate! })}</p>
                </div>
                <Link href="/my-journey/history" className={M_OUTLINE}>
                  {t("member.home.seeAll")}
                </Link>
              </>
            ) : (
              <p className="text-sm text-brown-deep">{t("member.home.noBlanket")}</p>
            )}
          </section>

          <section className={`${M_WHITE} flex flex-col items-start gap-2`}>
            <p className={M_LABEL}>{t("member.home.sectionToday")}</p>
            <h2 className="text-lg font-bold text-brown">{t("member.home.diaryTitle")}</h2>
            <p className="text-sm text-brown-soft">{streakLine}</p>
            <Link href="/my-journey/diary" className={`${M_PILL} mt-1`}>
              {t("member.home.openDiary")}
            </Link>
          </section>

          <section className={`${M_WHITE} flex flex-col items-start gap-2`}>
            <p className={M_LABEL}>{t("member.home.sectionLearn")}</p>
            <h2 className="text-lg font-bold text-brown">{t("member.home.lessonOf", { n: lessonN })}</h2>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-[#FBE3CC]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={LESSON_COUNT}
              aria-valuenow={lessons.done}
              aria-label={t("member.home.lessonsDone", { done: lessons.done })}
            >
              <div className="h-full rounded-full bg-mandi-bar" style={{ width: `${(lessons.done / LESSON_COUNT) * 100}%` }} />
            </div>
            <Link href={`/my-journey/learn#${lessons.current.id}`} className={`${M_PILL} mt-1`}>
              {t("member.home.carryOn")}
            </Link>
          </section>
        </div>

        {whatsApp && (
          <a href={whatsAppLink(whatsApp, "")} className="text-[13px] font-semibold text-terra hover:text-[#8A2F15]">
            {t("member.home.whatsapp")}
          </a>
        )}
      </div>
    </MemberShell>
  );
}
