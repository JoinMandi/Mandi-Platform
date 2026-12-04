import { redirect } from "next/navigation";
import { M_CREAM, M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import RecordingForm from "@/components/member/RecordingForm";
import { doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function Mic() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden className="flex-shrink-0 text-terra">
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6" />
      </g>
    </svg>
  );
}

/**
 * TP39, voice recording, shown once before her first booking. The wording is
 * C4's (src/lib/domain/consent.ts): a draft until the legal adviser signs it
 * off (D03, D09, D16), then frozen.
 */
export default async function RecordingPage() {
  const m = await requireMember("/my-journey/doctor/recording");
  const t = memberTranslator(m.lang);
  const screen = await doctorScreen(m, new Date());
  if (!screen) redirect("/my-journey/doctor");

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop back="/my-journey/doctor" backLabel={t("member.back")} />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-4 px-5 pt-4 lg:max-w-[640px] lg:p-0">
          <h1 className={M_TITLE}>{t("member.doctor.recording.title")}</h1>
          <div className={`${M_CREAM} flex items-center gap-3`}>
            <Mic />
            <p className="text-[15px] font-bold text-brown">{t("member.doctor.recording.voiceOnly")}</p>
          </div>
          <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-brown-deep">
            <p>{t("member.doctor.recording.helps")}</p>
            <p>{t("member.doctor.recording.notes")}</p>
            <p>{t("member.doctor.recording.pilot")}</p>
          </div>
          <RecordingForm />
        </div>
      </MemberText>
    </MemberShell>
  );
}
