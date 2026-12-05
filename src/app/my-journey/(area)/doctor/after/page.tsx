import Link from "next/link";
import { redirect } from "next/navigation";
import { FollowUpCard } from "@/components/member/doctor";
import { M_CREAM, M_OUTLINE, M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { appointmentWhen, blanketAgainDay } from "@/lib/domain/appointments";
import { dayMonth } from "@/lib/domain/member-dates";
import { doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/** TP53, after the doctor sends her outcome: the six-week follow-up and when we'll ask for her blanket again. */
export default async function FollowUpBookedPage() {
  const m = await requireMember("/my-journey/doctor/after");
  const t = memberTranslator(m.lang);
  const screen = await doctorScreen(m, new Date());
  if (!screen?.followUp) redirect("/my-journey/doctor");
  const doctor = screen.doctor.short;
  const f = screen.followUp;
  const when = appointmentWhen(f, m.lang);

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey" backLabel={t("member.back")} />
      <div className="flex flex-col gap-4 px-5 pb-6 pt-4 lg:max-w-[640px] lg:p-0">
        <header>
          <h1 className={M_TITLE}>{t("member.doctor.after.title")}</h1>
          <p className="mt-1 text-[15px] text-brown-deep">{t("member.doctor.after.line", { doctor })}</p>
        </header>
        <FollowUpCard label={t("member.doctor.after.label")} date={when.date} time={t("member.doctor.after.time", { from: when.from })} />
        <div className={`${M_CREAM} text-[13px] text-brown-deep lg:text-sm`}>
          {t("member.doctor.after.blanket", { date: dayMonth(blanketAgainDay(f.startsAt), m.lang), doctor })}
        </div>
        <Link href="/my-journey" className={M_OUTLINE}>
          {t("member.doctor.after.home")}
        </Link>
      </div>
    </MemberShell>
  );
}
