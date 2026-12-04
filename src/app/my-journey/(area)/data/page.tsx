import DataRequestForm from "@/components/member/DataRequestForm";
import { M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import { isDataRequestKind } from "@/lib/domain/member";
import { informationOfficer, requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/** TP72, Ask for your data. "Delete my account" on My privacy opens this with Delete chosen. */
export default async function AskForYourDataPage({ searchParams }: { searchParams: { kind?: string } }) {
  const m = await requireMember("/my-journey/data");
  const t = memberTranslator(m.lang);
  const address = informationOfficer();
  const officerLine = address ? t("member.data.officer", { address }) : t("member.data.officerNoAddress");

  return (
    <MemberShell current="me" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey/privacy" backLabel={t("member.back")} />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-4 px-5 pt-4 lg:max-w-[560px] lg:p-0">
          <div>
            <h1 className={M_TITLE}>{t("member.data.title")}</h1>
            <p className="mt-1 text-[15px] text-brown-deep">{t("member.data.line")}</p>
          </div>
          <DataRequestForm initial={isDataRequestKind(searchParams.kind) ? searchParams.kind : null} officerLine={officerLine} />
        </div>
      </MemberText>
    </MemberShell>
  );
}
