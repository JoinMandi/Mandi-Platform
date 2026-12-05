import { redirect } from "next/navigation";
import { M_CREAM, M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";
import { helpNumber } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

const TEAMS_PLAY = "https://play.google.com/store/apps/details?id=com.microsoft.teams";
const TEAMS_APP_STORE = "https://apps.apple.com/app/microsoft-teams/id1113153706";
const STORE_BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-brown px-4 py-2.5 text-[13px] font-bold text-[#FFF5E6] hover:bg-brown-deep";

/** TP45, How to join: shown when her doctor uses Teams. */
export default async function HowToJoinPage() {
  const m = await requireMember("/my-journey/doctor/join");
  const t = memberTranslator(m.lang);
  const screen = await doctorScreen(m, new Date());
  if (!screen || !screen.doctor.usesTeams) redirect("/my-journey/doctor");
  const doctor = screen.doctor.short;
  const number = helpNumber();
  const steps = [1, 2, 3, 4, 5].map((n) => t(`member.doctor.join.step${n}`, { doctor }));

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey/doctor" backLabel={t("member.back")} />
      <div className="flex flex-col gap-5 px-5 pb-6 pt-4 lg:max-w-[720px] lg:p-0">
        <header>
          <h1 className={M_TITLE}>{t("member.doctor.join.title")}</h1>
          <p className="mt-1 text-[15px] text-brown-deep">{t("member.doctor.join.line")}</p>
        </header>
        <ol className="flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3 rounded-[16px] bg-white px-4 py-3 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
              <span aria-hidden className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-mandi-bar text-sm font-bold text-brown">
                {i + 1}
              </span>
              <span className="pt-0.5 text-[15px] text-brown">{s}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3">
          <a href={TEAMS_PLAY} target="_blank" rel="noopener noreferrer" className={STORE_BUTTON}>
            {t("member.doctor.join.googlePlay")}
          </a>
          <a href={TEAMS_APP_STORE} target="_blank" rel="noopener noreferrer" className={STORE_BUTTON}>
            {t("member.doctor.join.appStore")}
          </a>
        </div>
        <div className={`${M_CREAM} text-[13px] text-brown-deep lg:text-sm`}>
          <p className="font-bold text-brown">{t("member.doctor.join.computerTitle")}</p>
          <p className="mt-1">{t("member.doctor.join.computer")}</p>
        </div>
        <p className="text-[13px] text-brown-deep">
          {number ? t("member.doctor.join.stuck", { number }) : t("member.doctor.join.stuckNoNumber")}
        </p>
      </div>
    </MemberShell>
  );
}
