import Link from "next/link";
import LessonPlayer, { type LessonItem } from "@/components/member/LessonPlayer";
import { MemberShell } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import { Logo } from "@/components/v4/kit";
import { LESSONS, lessonState } from "@/lib/domain/lessons";
import { lessonsFor, requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/** TP26, Menopause 101: six lessons from the content list, progress saved. */
export default async function LearnPage() {
  const m = await requireMember("/my-journey/learn");
  const t = memberTranslator(m.lang);
  const progress = await lessonsFor(m);
  const lessons: LessonItem[] = LESSONS.map((l) => ({
    id: l.id,
    n: l.n,
    title: t(l.titleKey),
    length: l.minutes ? t("member.learn.minutes", { n: l.minutes }) : null,
    videoUrl: l.videoUrl,
    state: lessonState(l, progress),
  }));

  return (
    <MemberShell current="learn" nav={navLabels(t)} lang={m.lang}>
      <MemberText strings={memberStrings(m.lang)}>
        {/* ── Phone ── */}
        <div className="lg:hidden">
          <header className="bg-mandi-hero px-[22px] pb-5 pt-5">
            <div className="flex items-center justify-between">
              <Link href="/my-journey" className="text-sm font-bold text-brown">
                <span aria-hidden>← </span>
                {t("member.back")}
              </Link>
              <Logo className="h-auto w-[72px]" />
            </div>
            <h1 className="mt-4 text-[26px] font-bold leading-tight text-brown">{t("member.learn.title")}</h1>
            <p className="text-sm font-semibold text-brown">{t("member.learn.line")}</p>
          </header>
          <LessonPlayer lessons={lessons} initial={progress.current.id} layout="phone" />
        </div>
        {/* ── Computer ── */}
        <div className="hidden lg:block">
          <LessonPlayer lessons={lessons} initial={progress.current.id} layout="computer" />
        </div>
      </MemberText>
    </MemberShell>
  );
}
