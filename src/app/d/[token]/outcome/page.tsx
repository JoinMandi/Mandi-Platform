import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { DoctorGone, DoctorShell, DS_BOX } from "@/components/doctor/kit";
import OutcomeForm from "@/components/doctor/OutcomeForm";
import { longDate, sastTime } from "@/lib/domain/member-dates";
import { doctorPageAllowed, outcomeForm } from "@/server/doctor-side";
import { memberTranslator } from "@/server/member-text";
import en from "../../../../../public/locales/en/common.json";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true }, referrer: "no-referrer" };

/** Flattens doctorSide.outcome into "key" → text for the client form (English: doctors read English). */
function outcomeStrings(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (node: unknown, prefix: string) => {
    if (typeof node === "string") out[prefix] = node;
    else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, prefix ? `${prefix}.${k}` : k);
  };
  walk(en.doctorSide.outcome, "");
  out.rateLimited = en.doctorSide.rateLimited;
  out.gone = en.doctorSide.goneTitle;
  return out;
}

/** TP51, the outcome form, for the appointment waiting for one. */
export default async function OutcomePage({ params }: { params: { token: string } }) {
  const t = memberTranslator("en");
  const forDoctors = t("doctorSide.forDoctors");
  if (!doctorPageAllowed(headers().get("x-forwarded-for"))) {
    return <DoctorGone forDoctors={forDoctors} title={t("doctorSide.rateLimited")} line="" />;
  }
  const form = await outcomeForm(params.token);
  if (!form) return <DoctorGone forDoctors={forDoctors} title={t("doctorSide.goneTitle")} line={t("doctorSide.goneLine")} />;

  return (
    <DoctorShell forDoctors={forDoctors}>
      <Link href={`/d/${params.token}`} className="text-sm font-bold text-brown print:hidden">
        <span aria-hidden>← </span>
        {t("doctorSide.title", { pilot: form.pilot })}
      </Link>
      <section className={`${DS_BOX} max-w-[760px]`}>
        <h1 className="text-[26px] font-bold text-brown">{t("doctorSide.outcome.title", { pilot: form.pilot })}</h1>
        {form.appointment ? (
          <>
            <p className="mb-5 mt-1 text-sm text-brown-deep">
              {t("doctorSide.outcome.line", { date: longDate(form.appointment.startsAt, "en"), time: sastTime(form.appointment.startsAt) })}
            </p>
            <OutcomeForm token={params.token} strings={outcomeStrings()} />
          </>
        ) : (
          <p className="mt-2 text-sm text-brown-deep">{t("doctorSide.outcome.error.noAppointment")}</p>
        )}
      </section>
    </DoctorShell>
  );
}
