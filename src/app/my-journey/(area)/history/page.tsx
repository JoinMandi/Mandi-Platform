import { M_TITLE, MemberBlanket, MemberShell, PhoneTop } from "@/components/member/kit";
import { blanketHistory } from "@/lib/domain/member-blankets";
import { shortDate } from "@/lib/domain/member-dates";
import { memberRuns, requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/**
 * TP56b, All my blankets: one per run, newest first, including any redo
 * before she joined. No compare or download at launch.
 */
export default async function AllMyBlanketsPage() {
  const m = await requireMember("/my-journey/history");
  const t = memberTranslator(m.lang);
  const history = blanketHistory(await memberRuns(m));
  const newestFirst = [...history].reverse();
  const latestId = history[history.length - 1]?.id;
  const label = t("member.blanket.alt");
  const band = (b: (typeof history)[number]) => t(`roadmap.band.${b.band}.label`);
  const when = (b: (typeof history)[number]) => `${shortDate(b.at, m.lang)} · ${t(`member.history.kind.${b.kind}`)}`;

  return (
    <MemberShell current="blanket" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey/blanket" backLabel={t("member.back")} />
      <div className="px-5 pt-4 lg:p-0">
        <h1 className={M_TITLE}>{t("member.history.title")}</h1>
        <p className="mt-1 text-[15px] text-brown-deep">{t("member.history.line")}</p>
      </div>

      {/* ── Phone: one card per blanket, newest first ── */}
      <ul className="flex flex-col gap-3 px-4 pt-4 lg:hidden">
        {newestFirst.map((b) => (
          <li key={b.id} className="flex items-center gap-4 rounded-[20px] bg-white px-4 py-[14px] shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
            <MemberBlanket answers={b.answers} golden={b.golden} patchPx={9} gapPx={2} label={label} />
            <div>
              <p className="text-base font-bold text-brown">
                {b.score} · {band(b)}
              </p>
              <p className="text-[13px] text-brown-soft">{when(b)}</p>
            </div>
          </li>
        ))}
      </ul>

      {/* ── Computer: side by side ── */}
      <ul className="hidden gap-4 lg:flex">
        {newestFirst.map((b) => (
          <li
            key={b.id}
            className={`flex flex-1 flex-col items-center gap-3 rounded-[22px] px-[22px] py-5 text-center shadow-[0_6px_18px_rgba(201,74,43,0.10)] ${
              b.kind === "fourMonths" ? "bg-[linear-gradient(170deg,#FFF6D6_0%,#FFE7C2_100%)]" : "bg-white"
            }`}
          >
            <MemberBlanket answers={b.answers} golden={b.golden} patchPx={22} gapPx={4} frame="computer" label={label} />
            <p className={`text-[30px] font-bold leading-none ${b.id === latestId ? "text-terra" : "text-brown"}`}>{b.score}</p>
            <p className="text-sm text-brown-soft">
              {band(b)}
              <br />
              {when(b)}
            </p>
          </li>
        ))}
      </ul>
    </MemberShell>
  );
}
