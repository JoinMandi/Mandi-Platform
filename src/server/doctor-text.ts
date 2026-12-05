/**
 * Stage 7a: her doctor's screens' text, put together in her language on the
 * server. No I/O: it turns what src/server/her-doctor.ts read into the
 * strings the presentational parts render.
 */
import type { AppointmentCardText } from "@/components/member/doctor";
import { appointmentWhen, type Appointment } from "@/lib/domain/appointments";
import type { Translate } from "@/lib/domain/locale-text";
import type { MemberLanguage } from "@/lib/domain/member-dates";
import type { HerDoctor } from "@/server/her-doctor";

/** "GP · Stellenbosch · English, Afrikaans". */
export function doctorLine(d: HerDoctor, t: Translate): string {
  return [t("member.doctor.gp"), d.town, d.languages.join(", ")].filter(Boolean).join(" · ");
}

export function appointmentCardText(
  a: Appointment,
  d: HerDoctor,
  opts: { intakeSent: boolean; showQuestions: boolean },
  t: Translate,
  lang: MemberLanguage,
): AppointmentCardText {
  const when = appointmentWhen(a, lang);
  return {
    label: t(a.kind === "quick" ? "member.doctor.appointment.quickLabel" : "member.doctor.appointment.label"),
    date: when.date,
    time: t("member.doctor.appointment.time", { from: when.from, to: when.to, doctor: d.short }),
    questions:
      a.kind === "first" && opts.showQuestions
        ? {
            label: t("member.doctor.appointment.questions"),
            value: t(opts.intakeSent ? "member.doctor.appointment.done" : "member.doctor.appointment.todo"),
            href: "/my-journey/doctor/before",
          }
        : null,
    recording: { label: t("member.doctor.appointment.recording"), value: t("member.doctor.appointment.recordingYes") },
    teams: d.usesTeams
      ? { text: t("member.doctor.appointment.teams"), link: t("member.doctor.appointment.howToJoin"), href: "/my-journey/doctor/join" }
      : null,
    // The booking system's own link arrives with the booking tool (7b); until then she contacts us.
    move: { label: t("member.doctor.appointment.moveCancel"), action: t("member.doctor.appointment.contactUs"), href: "/help/hermi" },
  };
}
