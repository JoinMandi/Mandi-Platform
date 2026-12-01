"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { MatchResult, MatchingDoctorItem, MatchingView } from "@/lib/types/models";
import { matchMember } from "@/server/actions/matching";
import { MainButton, SecondButton, SectionLabel, SmallText, TableBox, Td, Th, Window } from "@/components/admin/Board";

const ERRORS: Record<Extract<MatchResult, { ok: false }>["error"], string> = {
  notInQueue: "She is no longer waiting: someone may have matched her already. The list is refreshed.",
  doctor: "That doctor is no longer published.",
  doctorProfile: "That doctor's profile isn't ready for the email. Check town, intro and fee in Doctors.",
  noEmail: "She has no email on her account, so the email can't go. Nothing was recorded.",
  unavailable: "That didn't go through. Nothing was recorded. Please try again.",
};

const GAP_LABEL: Record<string, string> = { town: "town", intro: "intro", fee: "fee", languages: "languages" };

/** TP66: the queue, then the doctor to match her with, then one confirm step. */
export default function MatchingBoard({ view }: { view: MatchingView }) {
  const router = useRouter();
  const [pilot, setPilot] = useState<string | null>(null);
  const [doctor, setDoctor] = useState<MatchingDoctorItem | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const choosePilot = (id: string) => {
    setPilot(id);
    setDoctor(null);
    setMessage(null);
  };

  const send = () => {
    if (!pilot || !doctor) return;
    start(async () => {
      const result = await matchMember(pilot, doctor.id);
      if (result.ok) {
        setMessage({
          ok: true,
          text: result.emailQueued
            ? `${result.pilotId} is matched with ${result.doctorName}. "Meet your doctor" is on its way.`
            : `${result.pilotId} is matched with ${result.doctorName}. "Meet your doctor" was already sent.`,
        });
      } else {
        setMessage({ ok: false, text: ERRORS[result.error] });
      }
      setPilot(null);
      setDoctor(null);
      router.refresh();
    });
  };

  return (
    <Window title="Matching" summary={`${view.waiting} waiting · ${view.over24h} over 24h`}>
      {message && (
        <p
          role="status"
          className={`rounded-[12px] px-3 py-2 text-[13px] font-semibold ${
            message.ok ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"
          }`}
        >
          {message.text}
        </p>
      )}

      {view.queue.length === 0 ? (
        <SmallText>No one is waiting to be matched.</SmallText>
      ) : (
        <TableBox>
          <thead>
            <tr>
              <Th>Pilot ID</Th>
              <Th>Paid</Th>
              <Th>Waiting</Th>
              <Th>Language</Th>
              <Th>Province</Th>
              <Th>Group</Th>
              <Th>
                <span className="sr-only">Match</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {view.queue.map((q) => (
              <tr key={q.pilotId} className={pilot === q.pilotId ? "bg-[#FFF8EC]" : undefined}>
                <Td className="font-bold">{q.pilotId}</Td>
                <Td className="whitespace-nowrap">{q.paid}</Td>
                <Td className={`whitespace-nowrap ${q.overWarn ? "font-bold text-[#B8431F]" : ""}`}>{q.hoursWaiting} h</Td>
                <Td>{q.language}</Td>
                <Td>{q.province}</Td>
                <Td>{q.group}</Td>
                <Td className="text-right">
                  <MainButton onClick={() => choosePilot(q.pilotId)} aria-pressed={pilot === q.pilotId} disabled={pending}>
                    Match
                  </MainButton>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}

      {pilot && (
        <>
          <SectionLabel className="mt-2">Match {pilot} with</SectionLabel>
          {view.doctors.length === 0 ? (
            <SmallText>No published doctors yet. Add one in Doctors.</SmallText>
          ) : (
            <TableBox>
              <thead>
                <tr>
                  <Th>Doctor</Th>
                  <Th>Languages</Th>
                  <Th>Based</Th>
                  <Th>Free slots, 14 days</Th>
                  <Th>Active</Th>
                  <Th>
                    <span className="sr-only">Choose</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {view.doctors.map((d) => (
                  <tr key={d.id} className={doctor?.id === d.id ? "bg-[#FFF8EC]" : undefined}>
                    <Td className="font-bold">{d.name}</Td>
                    <Td className="whitespace-nowrap">{d.languages || "–"}</Td>
                    <Td>{d.based ?? "Not set"}</Td>
                    <Td>
                      <SmallText>Stage 7</SmallText>
                    </Td>
                    <Td>{d.active}</Td>
                    <Td className="text-right">
                      {d.gaps.length > 0 ? (
                        <SmallText className="whitespace-nowrap">Add {d.gaps.map((g) => GAP_LABEL[g] ?? g).join(", ")} in Doctors</SmallText>
                      ) : (
                        <SecondButton onClick={() => setDoctor(d)} aria-pressed={doctor?.id === d.id} disabled={pending}>
                          Choose
                        </SecondButton>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          )}
          <SmallText>
            Choosing a doctor sends &ldquo;Meet your doctor&rdquo; (TP37) signed by you. If she later changes doctor, she is
            asked again before anything is shared (C3).
          </SmallText>

          {doctor && (
            <div
              role="dialog"
              aria-label="Confirm match"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#F7A267] bg-[#FFF8EC] px-4 py-3"
            >
              <p className="text-[14px] text-[#4A352B]">
                Match <strong>{pilot}</strong> with <strong>{doctor.name}</strong>?
              </p>
              <div className="flex gap-2">
                <SecondButton onClick={() => setDoctor(null)} disabled={pending}>
                  Cancel
                </SecondButton>
                <MainButton onClick={send} disabled={pending}>
                  {pending ? "Sending…" : "Send Meet your doctor"}
                </MainButton>
              </div>
            </div>
          )}
        </>
      )}
    </Window>
  );
}
