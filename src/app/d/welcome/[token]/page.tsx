import type { Metadata } from "next";
import { headers } from "next/headers";
import OnboardingForm from "@/components/doctor/onboarding/OnboardingForm";
import { OnboardingGone, OnboardingShell } from "@/components/doctor/onboarding/kit";
import { INTAKE_QUESTION_ORDER } from "@/lib/domain/intake";
import { onboardingAllowed, onboardingFormModel, openOnboarding } from "@/server/doctor-onboarding";
import { doctorOnboardingStrings, memberTranslator } from "@/server/member-text";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Welcome to Mandi",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Stage 7c, doctor onboarding (A to F): the doctor's private link. Doctors are
 * not users; the token is the only key. A wrong, cancelled or expired link,
 * and a link for a doctor already live, all show the same plain page.
 * English only, like the rest of the doctor pages.
 */
export default async function DoctorWelcomePage({ params }: { params: { token: string } }) {
  const t = memberTranslator("en");
  const forDoctors = t("doctorSide.forDoctors");
  if (!onboardingAllowed(headers().get("x-forwarded-for"))) {
    return <OnboardingGone forDoctors={forDoctors} title={t("doctorSide.onboarding.rateLimited")} line="" />;
  }
  const screen = await openOnboarding(params.token);
  if (!screen) {
    return <OnboardingGone forDoctors={forDoctors} title={t("doctorSide.onboarding.goneTitle")} line={t("doctorSide.onboarding.goneLine")} />;
  }
  const everyQuestions = INTAKE_QUESTION_ORDER.map((k) => t(`member.doctor.before.${k}`).replace(/:$/, ""));

  return (
    <OnboardingShell forDoctors={forDoctors}>
      <OnboardingForm
        token={params.token}
        initial={onboardingFormModel(screen)}
        strings={doctorOnboardingStrings()}
        everyQuestions={everyQuestions}
      />
    </OnboardingShell>
  );
}
