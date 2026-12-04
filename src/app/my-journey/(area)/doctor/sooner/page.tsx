import { redirect } from "next/navigation";
import { M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import SoonerForm from "@/components/member/SoonerForm";
import { doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/** TP44b, See your doctor sooner. The emergency text is frozen wording. */
export default async function SeeSoonerPage() {
  const m = await requireMember("/my-journey/doctor/sooner");
  const t = memberTranslator(m.lang);
  const screen = await doctorScreen(m, new Date());
  if (!screen) redirect("/my-journey/doctor");

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey" backLabel={t("member.back")} />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-4 px-5 pb-6 pt-4 lg:max-w-[640px] lg:p-0">
          <h1 className={M_TITLE}>{t("member.doctor.sooner.title")}</h1>
          <p role="note" className="rounded-[16px] bg-[#FBD9C9] px-4 py-[14px] text-[15px] font-semibold text-brown">
            {t("member.doctor.sooner.emergency")}
          </p>
          <SoonerForm doctor={screen.doctor.short} />
        </div>
      </MemberText>
    </MemberShell>
  );
}
