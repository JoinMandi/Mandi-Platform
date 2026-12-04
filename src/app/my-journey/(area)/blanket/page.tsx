import Link from "next/link";
import { M_OUTLINE, M_WHITE, MemberBlanket, MemberShell, PhoneTop } from "@/components/member/kit";
import { blanketView, type BlanketView } from "@/lib/domain/member-blankets";
import { dayMonth, shortDate, type MemberLanguage } from "@/lib/domain/member-dates";
import type { Translate } from "@/lib/domain/locale-text";
import { memberRuns, requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function words(view: BlanketView, t: Translate, lang: MemberLanguage) {
  if (view.count === 1) {
    return { title: t("member.blanket.oneTitle"), line: t("member.blanket.oneLine", { date: dayMonth(view.latest.at, lang) }) };
  }
  const title =
    view.goldenCount === 1 ? t("member.blanket.goldenTitleOne") : t("member.blanket.goldenTitle", { count: view.goldenCount });
  const parts = [t("member.blanket.goldenLine")];
  if (view.changedMost) parts.push(t("member.blanket.changedMost", { area: t(`member.area.${view.changedMost}`) }));
  if (view.someHarder) parts.push(t("member.blanket.harder"));
  return { title, line: parts.join(" ") };
}

/** First MenoScore → latest MenoScore, with both dates. */
function ArrowCard({ view, lang, big }: { view: BlanketView; lang: MemberLanguage; big?: boolean }) {
  const n = big ? "text-[28px]" : "text-[22px]";
  return (
    <div className={`${M_WHITE} flex items-center justify-center gap-6`}>
      <div className="text-center">
        <p className={`${n} font-bold leading-none text-brown`}>{view.first.score}</p>
        <p className="mt-1 text-[13px] text-brown-soft">{shortDate(view.first.at, lang)}</p>
      </div>
      <svg width="40" height="16" viewBox="0 0 40 16" aria-hidden className="text-[#F47B4C]">
        <path d="M2 8h34M30 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="text-center">
        <p className={`${n} font-bold leading-none text-terra`}>{view.latest.score}</p>
        <p className="mt-1 text-[13px] text-brown-soft">{shortDate(view.latest.at, lang)}</p>
      </div>
    </div>
  );
}

/** TP24b, My blanket: her latest blanket, golden where she feels better than when she started. */
export default async function MyBlanketPage() {
  const m = await requireMember("/my-journey/blanket");
  const t = memberTranslator(m.lang);
  const view = blanketView(await memberRuns(m));
  const label = t("member.blanket.alt");

  if (!view) {
    return (
      <MemberShell current="blanket" nav={navLabels(t)} lang={m.lang}>
        <PhoneTop />
        <p className="px-5 pt-8 text-[15px] text-brown-deep lg:px-0 lg:pt-0">{t("member.blanket.none")}</p>
      </MemberShell>
    );
  }

  const { title, line } = words(view, t, m.lang);
  const date = shortDate(view.latest.at, m.lang);
  const many = view.count > 1;

  return (
    <MemberShell current="blanket" nav={navLabels(t)} lang={m.lang}>
      {/* ── Phone ── */}
      <div className="lg:hidden">
        <PhoneTop right={<span className="text-[13px] font-semibold text-brown-soft">{date}</span>} />
        <div className="flex flex-col items-center gap-4 px-5 pt-5 text-center">
          <p className="text-[13px] font-bold tracking-[2px] text-terra">{t("member.blanket.label")}</p>
          <div className="rounded-[22px] bg-white p-3 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
            <MemberBlanket answers={view.latest.answers} golden={view.latest.golden} patchPx={27} gapPx={4} label={label} />
          </div>
          <h1 className="text-[26px] font-bold leading-tight text-brown">{title}</h1>
          <p className="text-[15px] leading-snug text-brown-deep">{line}</p>
          {many && (
            <div className="w-full">
              <ArrowCard view={view} lang={m.lang} />
            </div>
          )}
          <Link href="/my-journey/history" className={M_OUTLINE}>
            {t("member.blanket.seeAll")}
          </Link>
        </div>
      </div>

      {/* ── Computer ── */}
      <div className="hidden items-start gap-11 lg:flex">
        <div className="rounded-[26px] bg-white p-4 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
          <MemberBlanket answers={view.latest.answers} golden={view.latest.golden} patchPx={38} gapPx={5} frame="computer" label={label} />
        </div>
        <div className="flex max-w-[460px] flex-col gap-4 pt-2">
          <p className="text-[13px] font-bold uppercase tracking-[2px] text-terra">{t("member.blanket.labelDate", { date })}</p>
          <h1 className="text-[34px] font-bold leading-tight text-brown">{title}</h1>
          <p className="text-[15px] leading-snug text-brown-deep">{line}</p>
          {many && <ArrowCard view={view} lang={m.lang} big />}
          <Link href="/my-journey/history" className={M_OUTLINE}>
            {t("member.blanket.seeAll")}
          </Link>
        </div>
      </div>
    </MemberShell>
  );
}
