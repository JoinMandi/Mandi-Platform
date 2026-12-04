import Link from "next/link";
import ConsentAction from "@/components/member/ConsentAction";
import { M_LINK, M_OUTLINE, M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import type { PrivacyRow } from "@/lib/domain/member";
import { shortDate, type MemberLanguage } from "@/lib/domain/member-dates";
import type { Translate } from "@/lib/domain/locale-text";
import { privacyScreen, requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function subLine(row: PrivacyRow, t: Translate, lang: MemberLanguage, doctor: string | null): string {
  if (row.code === "C4") return t("member.privacy.voiceLine");
  if (row.code === "C5") return (row.channels ?? []).map((c) => t(`member.privacy.channel.${c}`)).join(", ");
  const date = shortDate(row.givenAt!, lang);
  if (row.code === "C1") return t("member.privacy.givenAge", { date });
  if (row.code === "C3" && doctor) return t("member.privacy.givenDoctor", { date, doctor });
  return t("member.privacy.given", { date });
}

/** TP63, My privacy: every consent she gave, with its date; withdraw writes a withdrawn row. */
export default async function MyPrivacyPage() {
  const m = await requireMember("/my-journey/privacy");
  const t = memberTranslator(m.lang);
  const { rows, doctor } = await privacyScreen(m);

  return (
    <MemberShell current="me" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey/me" backLabel={t("member.back")} />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-3 px-5 pt-4 lg:max-w-[900px] lg:p-0">
          <div>
            <h1 className={M_TITLE}>{t("member.privacy.title")}</h1>
            <p className="mt-1 text-[15px] text-brown-deep">{t("member.privacy.line")}</p>
          </div>
          <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
            {rows.map((row) => {
              const name = t(`member.privacy.name.${row.code}`);
              return (
                <li key={row.code} className="flex flex-wrap items-start justify-between gap-x-4 border-b border-[#F6E3D1] py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-brown">{name}</p>
                    <p className="text-[13px] text-brown-soft">{subLine(row, t, m.lang, doctor)}</p>
                  </div>
                  {row.action === "required" ? (
                    <span className="text-[13px] font-semibold text-brown-soft">{t("member.privacy.required")}</span>
                  ) : row.action === "withdraw" || row.action === "change" ? (
                    <ConsentAction code={row.code} name={name} kind={row.action} />
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-col items-center gap-3 lg:flex-row lg:gap-6">
            <Link href="/my-journey/data" className={M_OUTLINE}>
              {t("member.privacy.askData")}
            </Link>
            <Link href="/my-journey/data?kind=delete" className={`${M_LINK} text-[13px]`}>
              {t("member.privacy.deleteAccount")}
            </Link>
          </div>
        </div>
      </MemberText>
    </MemberShell>
  );
}
