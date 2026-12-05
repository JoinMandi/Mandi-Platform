/**
 * Stage 7a building blocks from Evelien's board 7 (G_Booking, XG_Booking):
 * her doctor's row, the appointment card (TP42) and the follow-up card
 * (TP53). Presentation only: every string arrives already in her language.
 */
import Image from "next/image";
import Link from "next/link";
import { M_LINK } from "@/components/member/kit";

/** "YOUR DOCTOR": 13 px bold, letter-spacing 2 px, #B8431F. */
export const D_LABEL = "text-[13px] font-bold tracking-[2px] text-terra";

/** Round photo 72 px, or a gradient circle with initials. */
export function DoctorPhoto({ url, initials, alt, size = 72 }: { url: string | null; initials: string; alt: string; size?: number }) {
  return (
    <div
      className="relative flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-mandi-hero text-xl font-bold text-brown"
      style={{ width: size, height: size }}
    >
      {url ? <Image src={url} alt={alt} fill sizes={`${size}px`} className="object-cover" /> : <span aria-hidden>{initials}</span>}
    </div>
  );
}

/** Photo, then name 16 px bold and "GP · [Town] · [languages]" 13 px. */
export function DoctorRow({
  name,
  line,
  photoUrl,
  initials,
}: {
  name: string;
  line: string;
  photoUrl: string | null;
  initials: string;
}) {
  return (
    <div className="flex items-center gap-4">
      <DoctorPhoto url={photoUrl} initials={initials} alt={name} />
      <div>
        <p className="text-base font-bold text-brown lg:text-lg">{name}</p>
        <p className="text-[13px] text-brown-deep lg:text-sm">{line}</p>
      </div>
    </div>
  );
}

export interface AppointmentCardText {
  label: string;
  date: string;
  time: string;
  questions: { label: string; value: string; href: string } | null;
  recording: { label: string; value: string };
  teams: { text: string; link: string; href: string } | null;
  move: { label: string; action: string; href: string };
}

/** TP42: dark brown card with the date written out, white rows under it, Teams card, then "Move or cancel". */
export function AppointmentCard({ text }: { text: AppointmentCardText }) {
  return (
    <section className="flex flex-col gap-2" aria-label={text.label}>
      <div className="rounded-[20px] bg-mandi-dark px-5 py-4 text-[#FFF5E6]">
        <p className="text-[13px] font-bold tracking-[2px] text-[#FFE7CC]">{text.label}</p>
        <p className="mt-1 text-[22px] font-bold leading-tight">{text.date}</p>
        <p className="mt-0.5 text-[13px] text-[#FFE7CC] lg:text-sm">{text.time}</p>
      </div>
      <div className="rounded-[20px] bg-white px-4 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
        {text.questions && (
          <Link href={text.questions.href} className="flex items-center justify-between gap-3 border-b border-[#F6E3D1] py-3 text-[13px] lg:text-sm">
            <span className="font-bold text-brown">{text.questions.label}</span>
            <span className={text.questions.value ? "font-semibold text-terra" : ""}>{text.questions.value}</span>
          </Link>
        )}
        <div className="flex items-center justify-between gap-3 py-3 text-[13px] lg:text-sm">
          <span className="font-bold text-brown">{text.recording.label}</span>
          <span className="text-right text-brown-deep">{text.recording.value}</span>
        </div>
      </div>
      {text.teams && (
        <div className="rounded-[20px] bg-mandi-card px-4 py-[14px] text-[13px] text-brown-deep lg:text-sm">
          <p>{text.teams.text}</p>
          <Link href={text.teams.href} className={`${M_LINK} mt-1 inline-block`}>
            {text.teams.link}
          </Link>
        </div>
      )}
      <p className="text-[13px] text-brown-deep lg:text-sm">
        <span>{text.move.label}: </span>
        <Link href={text.move.href} className={M_LINK}>
          {text.move.action}
        </Link>
      </p>
    </section>
  );
}

/** TP53: "SIX-WEEK FOLLOW-UP", the date, "18:00 · online · a shorter appointment at a lower fee". */
export function FollowUpCard({ label, date, time }: { label: string; date: string; time: string }) {
  return (
    <div className="rounded-[20px] bg-mandi-dark px-5 py-4 text-[#FFF5E6]">
      <p className="text-[13px] font-bold tracking-[2px] text-[#FFE7CC]">{label}</p>
      <p className="mt-1 text-[22px] font-bold leading-tight">{date}</p>
      <p className="mt-0.5 text-[13px] text-[#FFE7CC] lg:text-sm">{time}</p>
    </div>
  );
}
