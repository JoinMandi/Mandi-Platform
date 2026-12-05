/**
 * Stage 7c, G: "View answers" on /admin/doctors. Everything the doctor filled
 * in on her onboarding link (A to F), read-only: the extra questions she chose
 * and her note to the team. Presentation only.
 */
import { AGREEMENTS, HOURS, ONBOARDING_SECTIONS } from "@/lib/domain/doctor-onboarding";
import { shortDate } from "@/lib/domain/member-dates";
import type { DoctorOnboardingAnswers } from "@/lib/types/models";

const SECTION: Record<(typeof ONBOARDING_SECTIONS)[number], string> = {
  about: "About you",
  appointments: "Appointments",
  fees: "Fees",
  before: "Before the consultation",
  agreements: "Agreements",
};

const HOUR: Record<(typeof HOURS)[number], string> = {
  weekday_mornings: "Weekday mornings",
  weekday_afternoons: "Weekday afternoons",
  weekday_evenings: "Weekday evenings",
  saturdays: "Saturdays",
};

const AGREEMENT: Record<(typeof AGREEMENTS)[number], string> = {
  recording: "Voice-recorded consultations during the pilot, audio only",
  cover: "Covers for another Mandi doctor when they're away",
  training: "Mandi's menopause training before the first patient",
  notes: "Clinical notes in own records; outcome form takes choices, not notes",
};

const VIDEO: Record<string, string> = {
  teams: "Microsoft Teams, has an account",
  teams_help: "Teams, needs help setting up",
  other: "Another platform",
};

function rand(n: number | null): string {
  return n === null ? "–" : `R${n.toLocaleString("en-ZA")}`;
}

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-brown/60">{k}</dt>
          <dd className="whitespace-pre-line font-medium text-brown">{v || "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-cream-soft px-5 py-4">
      <h3 className="text-[11px] font-bold uppercase tracking-[1.5px] text-terra">{title}</h3>
      {children}
    </section>
  );
}

export default function OnboardingAnswers({ answers }: { answers: DoctorOnboardingAnswers }) {
  const { doctor: d, onboarding: o } = answers;
  if (!o || o.status === "not_sent") return <p className="text-sm text-brown/60">No onboarding link has been sent yet.</p>;
  const when = (at: string | null) => (at ? shortDate(at, "en") : "–");

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-brown/70">
        Sent {when(o.sent_at)} · Started {when(o.started_at)} · Submitted {when(o.submitted_at)} · Saved:{" "}
        {ONBOARDING_SECTIONS.filter((s) => o.sections_done.includes(s)).map((s) => SECTION[s]).join(", ") || "nothing yet"}
      </p>
      <Block title={SECTION.about}>
        <Rows
          rows={[
            ["Name", d.name],
            ["Practice name", o.practice_name ?? ""],
            ["Town", d.town ?? ""],
            ["HPCSA number", o.hpcsa_number ?? ""],
            ["Languages", (d.languages ?? []).join(", ")],
            ["Photo", d.photo_url ? "Uploaded" : "Not yet"],
            ["Bio", d.bio ?? ""],
          ]}
        />
      </Block>
      <Block title={SECTION.appointments}>
        <Rows
          rows={[
            ["Booking", o.booking_mode === "mandi" ? "Mandi's booking (Calendly): set up her calendar" : o.booking_mode === "own" ? "Her own booking page: the team adds appointments" : ""],
            ["30-minute link", d.booking_url ?? ""],
            ["15-minute link", d.booking_url_quick ?? ""],
            ["Video", o.video_platform ? `${VIDEO[o.video_platform]}${o.video_other ? `: ${o.video_other}` : ""}` : ""],
            ["Hours", HOURS.filter((h) => o.hours.includes(h)).map((h) => HOUR[h]).join(", ")],
          ]}
        />
      </Block>
      <Block title={SECTION.fees}>
        <Rows
          rows={[
            ["First consultation (30 min)", rand(o.fee_first)],
            ["Follow-up", rand(o.fee_follow_up)],
            ["Quick 15-minute", rand(o.fee_quick)],
            ["Helps with medical aid claims", o.claims_help === null ? "" : o.claims_help ? "Yes" : "No"],
          ]}
        />
      </Block>
      <Block title={SECTION.before}>
        <Rows
          rows={[
            ["Extra questions chosen", answers.extraTitles.length > 0 ? answers.extraTitles.join("\n") : "None"],
            ["Her note to the team", o.note ?? ""],
          ]}
        />
      </Block>
      <Block title={SECTION.agreements}>
        <Rows
          rows={[
            [AGREEMENT.recording, o.agreed_recording_at ? `Ticked ${when(o.agreed_recording_at)}` : "Not ticked"],
            [AGREEMENT.cover, o.agreed_cover_at ? `Ticked ${when(o.agreed_cover_at)}` : "Not ticked"],
            [AGREEMENT.training, o.agreed_training_at ? `Ticked ${when(o.agreed_training_at)}` : "Not ticked"],
            [AGREEMENT.notes, o.agreed_notes_at ? `Ticked ${when(o.agreed_notes_at)}` : "Not ticked"],
          ]}
        />
      </Block>
    </div>
  );
}
