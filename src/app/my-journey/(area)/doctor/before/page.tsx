import { redirect } from "next/navigation";
import BeforeForm from "@/components/member/BeforeForm";
import { MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import { emptyIntake } from "@/lib/domain/intake";
import { doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/**
 * TP46, Before your consultation. Every question is optional; she can change
 * her answers until her first appointment starts. Only her doctor sees them,
 * through her doctor link, under C3.
 */
export default async function BeforeConsultationPage() {
  const m = await requireMember("/my-journey/doctor/before");
  const t = memberTranslator(m.lang);
  const screen = await doctorScreen(m, new Date());
  if (!screen) redirect("/my-journey/doctor");
  const doctor = screen.doctor.short;

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey" backLabel={t("member.back")} />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-5 px-5 pb-6 pt-4 lg:max-w-[720px] lg:p-0">
          <header className="rounded-[20px] bg-mandi-card px-5 py-4 lg:rounded-[24px] lg:bg-mandi-band lg:px-7 lg:py-6">
            <h1 className="text-[22px] font-bold leading-tight text-brown lg:text-[28px]">{t("member.doctor.before.title", { doctor })}</h1>
            <p className="mt-1 text-[13px] text-brown-deep lg:text-[15px] lg:text-brown">{t("member.doctor.before.line")}</p>
          </header>
          {!screen.intakeOpen && (
            <p role="status" className="rounded-[12px] bg-[#FFF0D2] px-4 py-3 text-sm font-semibold text-[#7A4A12]">
              {t("member.doctor.before.closed")}
            </p>
          )}
          <BeforeForm
            initial={screen.intake?.answers ?? emptyIntake()}
            doctor={doctor}
            editable={screen.intakeOpen}
            extraQuestions={screen.extraQuestions}
          />
        </div>
      </MemberText>
    </MemberShell>
  );
}
