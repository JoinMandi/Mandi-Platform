import Link from "next/link";
import { Logo } from "@/components/v4/kit";
import { AppointmentCard, D_LABEL, DoctorRow } from "@/components/member/doctor";
import { M_CREAM, M_LINK, M_MAIN, MemberShell, PhoneTop } from "@/components/member/kit";
import { appointmentWhen } from "@/lib/domain/appointments";
import { askForTime } from "@/server/actions/her-doctor";
import { appointmentCardText, doctorLine } from "@/server/doctor-text";
import { bookingUrlFor, doctorScreen } from "@/server/her-doctor";
import { requireMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

/**
 * TP38, Your doctor: who she is, then "Choose a time". The first time,
 * "Choose a time" goes to the voice recording screen (TP39); after that it
 * opens her doctor's booking link in a new tab. With an appointment booked,
 * her appointment card (TP42) shows instead.
 */
export default async function YourDoctorPage({ searchParams }: { searchParams: { asked?: string } }) {
  const m = await requireMember("/my-journey/doctor");
  const t = memberTranslator(m.lang);
  const now = new Date();
  const screen = await doctorScreen(m, now);

  if (!screen) {
    return (
      <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
        <PhoneTop back="/my-journey" backLabel={t("member.back")} />
        <div className="flex flex-col gap-2 px-5 pt-4 lg:max-w-[640px] lg:p-0">
          <h1 className="text-[26px] font-bold text-brown">{t("member.doctor.findingTitle")}</h1>
          <p className="text-[15px] text-brown-deep">{t("member.doctor.findingLine")}</p>
        </div>
      </MemberShell>
    );
  }

  const d = screen.doctor;
  const next = screen.next;
  const url = screen.recordingGiven && d.hasFirstLink ? await bookingUrlFor(m, "first") : null;
  // No booking link: "Choose a time" tells the team (askForTime), then this card shows.
  const asked = searchParams.asked === "1";
  const followUp = screen.followUp;

  const choose = next ? null : !screen.recordingGiven ? (
    <Link href="/my-journey/doctor/recording" className={M_MAIN}>
      {t("member.doctor.chooseTime")}
    </Link>
  ) : url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className={M_MAIN}>
      {t("member.doctor.chooseTime")}
    </a>
  ) : asked ? null : (
    <form action={askForTime}>
      <button type="submit" className={M_MAIN}>
        {t("member.doctor.chooseTime")}
      </button>
    </form>
  );

  return (
    <MemberShell current="home" nav={navLabels(t)} lang={m.lang}>
      <header className="bg-mandi-hero px-[22px] pb-6 pt-5 lg:rounded-[24px] lg:bg-mandi-band lg:px-7 lg:py-6">
        <div className="flex items-center justify-between lg:hidden">
          <Link href="/my-journey" className="text-sm font-bold text-brown">
            <span aria-hidden>← </span>
            {t("member.back")}
          </Link>
          <Logo className="h-auto w-[72px]" />
        </div>
        <h1 className="mt-4 text-[26px] font-bold leading-tight text-brown lg:mt-0 lg:text-[32px]">{t("member.doctor.heroTitle")}</h1>
        <p className="text-sm font-semibold text-brown lg:text-[15px]">{t("member.doctor.heroLine")}</p>
      </header>

      <div className="flex flex-col gap-4 px-5 pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:p-0">
        <section className="flex flex-col gap-3">
          <p className={D_LABEL}>{t("member.doctor.label")}</p>
          <DoctorRow name={d.fullName} line={doctorLine(d, t)} photoUrl={d.photoUrl} initials={d.initials} />
          {d.bio && <p className="whitespace-pre-line text-[13px] leading-relaxed text-brown-deep lg:text-sm">{d.bio}</p>}
          <div className={`${M_CREAM} text-[13px] text-brown-deep lg:text-sm`}>
            <p>{t("member.doctor.trained", { doctor: d.short })}</p>
            {d.claimsHelp && <p className="mt-1.5">{t("member.doctor.claim", { doctor: d.short })}</p>}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          {next && (
            <AppointmentCard
              text={appointmentCardText(next, d, { intakeSent: Boolean(screen.intake), showQuestions: screen.intakeOpen }, t, m.lang)}
            />
          )}
          {followUp && followUp.id !== next?.id && (
            <Link href="/my-journey/doctor/after" className={`${M_CREAM} text-[13px] font-semibold text-brown`}>
              {t("member.doctor.after.label")} · {appointmentWhen(followUp, m.lang).date}
            </Link>
          )}
          {asked && !next && (
            <div role="status" className="rounded-[20px] bg-white px-4 py-[14px] text-[15px] font-bold text-brown shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
              {t("member.doctor.noLink", { doctor: d.short })}
            </div>
          )}
          {choose}
          {!next && (
            <Link href="/help/hermi" className={`${M_LINK} text-center text-[13px] lg:text-left`}>
              {t("member.doctor.cantFind")}
            </Link>
          )}
          <Link href="/my-journey/doctor/sooner" className={`${M_LINK} text-center text-[13px] lg:text-left`}>
            {t("member.home.worrying")} {t("member.home.seeSooner")}
          </Link>
        </section>
      </div>
    </MemberShell>
  );
}
