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
import { appointmentWhen } from "@/lib/domain/appointments";
import { type StageCard } from "@/lib/domain/member";
import { dayMonth, greetingFor, longDate, shortDate } from "@/lib/domain/member-dates";
import { whatsAppLink } from "@/lib/domain/joining";
import type { Translate } from "@/lib/domain/locale-text";
import { homeScreen, requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

type StageText = {
  title: string;
  line: string;
  href: string | null;
  questions: { value: string; done: boolean } | null;
};

/** The stage card through her doctor journey: finding, matched, appointment, follow-up, doctor. */
function stageText(card: StageCard, t: Translate, lang: "en" | "af"): StageText {
  if (card.kind === "finding") {
    return { title: t("member.home.findingTitle"), line: t("member.home.findingLine"), href: null, questions: null };
  }
  const doctor = card.doctor;
  if (card.kind === "matched") {
    return { title: t("member.home.meetDoctor"), line: t("member.home.matchedLineChoose"), href: "/my-journey/doctor", questions: null };
  }
  if (card.kind === "appointment" || card.kind === "followUp") {
    const when = appointmentWhen(card.appointment, lang);
    const line =
      card.kind === "followUp"
        ? t("member.home.followUpLine", { doctor })
        : card.appointment.kind === "quick"
          ? t("member.home.quickLine", { doctor })
          : t("member.home.appointmentLine", { doctor });
    const questions =
      card.kind === "appointment" && card.intakeDone !== null
        ? { value: t(card.intakeDone ? "member.home.questionsDone" : "member.home.questionsTodo"), done: card.intakeDone }
        : null;
    return {
      title: t("member.home.appointmentTitle", { date: dayMonth(card.appointment.startsAt, lang), from: when.from }),
      line,
      href: card.kind === "followUp" ? "/my-journey/doctor/after" : "/my-journey/doctor",
      questions,
    };
  }
  return {
    title: card.town ? t("member.home.matchedTitle", { doctor, town: card.town }) : t("member.home.matchedTitleNoTown", { doctor }),
    line: t("member.home.doctorLine"),
    href: "/my-journey/doctor",
    questions: null,
  };
}

/** The dark stage card's text, a link to her doctor when there is one. */
function StageBody({ stage, label }: { stage: StageText; label: string }) {
  const body = (
    <>
      <p className="text-[13px] font-bold tracking-[1px] text-[#FFE7CC]">{label}</p>
      <p className="mt-1 text-base font-bold text-[#FFF5E6]">{stage.title}</p>
      <p className="mt-0.5 text-[13px] text-[#FFE7CC]">{stage.line}</p>
    </>
  );
  return stage.href ? (
    <Link href={stage.href} className="block px-4 py-[14px]">
      {body}
    </Link>
  ) : (
    <div className="px-4 py-[14px]">{body}</div>
  );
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
  // "Something worrying you?" once she has a doctor.
  const worrying = card !== null && card.kind !== "finding";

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
            <section className="overflow-hidden rounded-[20px] bg-mandi-dark">
              <StageBody stage={stage} label={t("member.home.stageLabel")} />
              {stage.questions && (
                <Link href="/my-journey/doctor/before" className="flex items-center justify-between gap-3 border-t border-[#8A4A35] px-4 py-3 text-[13px]">
                  <span className="font-bold text-[#FFF5E6]">{t("member.home.questions")}</span>
                  <span className={stage.questions.done ? "font-semibold text-[#FFE7CC]" : "rounded-full bg-[#FFF5DA] px-2.5 py-0.5 font-bold text-brown"}>
                    {stage.questions.value}
                  </span>
                </Link>
              )}
            </section>
          )}
          {worrying && (
            <Link href="/my-journey/doctor/sooner" className={`${M_WHITE} flex items-center justify-between gap-3`}>
              <span className="text-base font-bold text-brown">{t("member.home.worrying")}</span>
              <span className={M_PILL}>{t("member.home.seeSooner")}</span>
            </Link>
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
            <div className="flex max-w-[380px] flex-col gap-2 rounded-[18px] bg-cream px-[18px] py-[14px]">
              <div>
                <p className={M_LABEL}>{t("member.home.stageLabel")}</p>
                <p className="mt-1 text-base font-bold text-brown">{stage.title}</p>
                <p className="text-[13px] text-brown-deep">{stage.line}</p>
              </div>
              {stage.questions && (
                <Link href="/my-journey/doctor/before" className="flex items-center justify-between gap-3 border-t border-cream-deep pt-2 text-[13px]">
                  <span className="font-bold text-brown">{t("member.home.questions")}</span>
                  <span className={stage.questions.done ? "font-semibold text-brown-deep" : "font-bold text-terra"}>{stage.questions.value}</span>
                </Link>
              )}
              {stage.href && (
                <Link href={stage.href} className={`${M_PILL} self-start`}>
                  {t("member.home.openDoctor")}
                </Link>
              )}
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

        {worrying && (
          <Link href="/my-journey/doctor/sooner" className={`${M_WHITE} flex items-center justify-between gap-3`}>
            <span className="text-base font-bold text-brown">{t("member.home.worrying")}</span>
            <span className={M_PILL}>{t("member.home.seeSooner")}</span>
          </Link>
        )}

        {whatsApp && (
          <a href={whatsAppLink(whatsApp, "")} className="text-[13px] font-semibold text-terra hover:text-[#8A2F15]">
            {t("member.home.whatsapp")}
          </a>
        )}
      </div>
    </MemberShell>
  );
}
