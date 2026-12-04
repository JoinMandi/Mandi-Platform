import DiaryForm, { type DiaryRow } from "@/components/member/DiaryForm";
import { M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import { CHOICES, questionIdOf, scaleFor, type DiaryItem } from "@/lib/domain/member-diary";
import { longDate } from "@/lib/domain/member-dates";
import { symptomName } from "@/lib/domain/results";
import type { Translate } from "@/lib/domain/locale-text";
import { diaryScreen, requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function itemName(item: DiaryItem, t: Translate): string {
  const id = questionIdOf(item);
  return id === null ? t(`member.diary.item.${item}`) : symptomName(t(`questionnaire.q${id}.text`));
}

/** TP25, the daily diary. */
export default async function DiaryPage() {
  const m = await requireMember("/my-journey/diary");
  const now = new Date();
  const t = memberTranslator(m.lang);
  const { items, saved } = await diaryScreen(m, now);

  const rows: DiaryRow[] = items.map((item) => {
    const scale = scaleFor(item);
    return {
      item,
      name: itemName(item, t),
      everyDay: questionIdOf(item) === null,
      choices: CHOICES[scale].map((c) => t(`member.diary.choice.${scale}.${c}`)),
      value: saved[item] ?? null,
    };
  });

  return (
    <MemberShell current="diary" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey" backLabel={t("member.back")} />
      <div className="flex flex-col gap-4 px-5 pt-4 lg:max-w-[900px] lg:p-0">
        <div>
          <p className="text-[13px] font-semibold text-brown-soft">{longDate(now, m.lang)}</p>
          <h1 className={M_TITLE}>{t("member.diary.title")}</h1>
          <p className="mt-1 text-[15px] text-brown-deep">{t("member.diary.line")}</p>
        </div>
        <MemberText strings={memberStrings(m.lang)}>
          <DiaryForm rows={rows} />
        </MemberText>
      </div>
    </MemberShell>
  );
}
