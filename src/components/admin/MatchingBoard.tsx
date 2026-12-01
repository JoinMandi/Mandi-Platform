"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { waitIsLong, waitingLabel } from "@/lib/domain/matching";
import type { MatchDoctorItem, MatchingScreen, MatchResult } from "@/lib/types/models";
import { chooseDoctor } from "@/server/actions/matching";
import { BoardTable, MainButton, SecondButton, SectionLabel, Small, Td, Th, Window } from "@/components/admin/board";

const ERRORS: Record<Extract<MatchResult, { ok: false }>["error"], string> = {
  notWaiting: "She is no longer waiting to be matched. The list has been refreshed.",
  notFound: "That pilot ID was not found.",
  doctor: "That doctor is not published any more.",
  doctorIncomplete: "This doctor's profile needs a town, an intro and a fee before Meet your doctor can go.",
  noEmail: "She has no account email yet, so Meet your doctor can't be sent. Ask Busi to check.",
  signer: "Meet your doctor is signed with your first name, taken from your Mandi address. Yours doesn't give one: ask Busi.",
  failed: "That didn't work. Nothing was sent. Please try again.",
};

const MISSING: Record<string, string> = { town: "town", intro: "intro", languages: "languages", fee: "fee" };

/**
 * Doctors who can be chosen (profile complete) and speak her language first,
 * then by fewest active members.
 */
function forHer(doctors: MatchDoctorItem[], language: "English" | "Afrikaans"): MatchDoctorItem[] {
  const speaks = (d: MatchDoctorItem) => (language === "Afrikaans" ? d.speaksAfrikaans : d.speaksEnglish);
  const ready = (d: MatchDoctorItem) => d.missing.length === 0;
  return [...doctors].sort(
    (a, b) =>
      Number(ready(b)) - Number(ready(a)) ||
      Number(speaks(b)) - Number(speaks(a)) ||
      a.active - b.active ||
      a.name.localeCompare(b.name),
  );
}

export default function MatchingBoard({ screen }: { screen: MatchingScreen }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<MatchDoctorItem | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const over24 = screen.queue.filter((q) => waitIsLong(q.waitingHours)).length;
  const her = screen.queue.find((q) => q.pilotId === selected) ?? null;

  const pick = (pilotId: string) => {
    setSelected(pilotId === selected ? null : pilotId);
    setConfirming(null);
    setNotice(null);
  };

  const send = (doctor: MatchDoctorItem) => {
    if (!her) return;
    startTransition(async () => {
      const result = await chooseDoctor(her.pilotId, doctor.id);
      if (result.ok) {
        setNotice({ ok: true, text: `Matched ${result.pilotId} with ${result.doctorName}. Meet your doctor is on its way.` });
        setSelected(null);
      } else {
        setNotice({ ok: false, text: ERRORS[result.error] });
        if (result.error === "notWaiting") setSelected(null);
      }
      setConfirming(null);
      router.refresh();
    });
  };

  return (
    <Window
      labelledBy="matching-title"
      title="Matching"
      summary={`${screen.queue.length} waiting · ${over24} over 24h`}
    >
      {notice && (
        <p
          role="status"
          className={`rounded-[12px] px-[14px] py-[10px] text-[13px] font-semibold ${
            notice.ok ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"
          }`}
        >
          {notice.text}
        </p>
      )}

      {screen.queue.length === 0 ? (
        <Small>No one is waiting to be matched.</Small>
      ) : (
        <BoardTable label="Waiting to be matched, oldest first">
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
            {screen.queue.map((q) => (
              <tr key={q.pilotId} className={q.pilotId === selected ? "bg-[#FFF8F0]" : undefined}>
                <Td className="font-bold">{q.pilotId}</Td>
                <Td className="whitespace-nowrap">{q.paid}</Td>
                <Td className={`whitespace-nowrap ${waitIsLong(q.waitingHours) ? "font-bold text-[#B8431F]" : ""}`}>
                  {waitingLabel(q.waitingHours)}
                </Td>
                <Td>{q.language}</Td>
                <Td>{q.province ?? "Not asked"}</Td>
                <Td>{q.group}</Td>
                <Td align="right">
                  <MainButton onClick={() => pick(q.pilotId)} aria-pressed={q.pilotId === selected} disabled={pending}>
                    Match
                  </MainButton>
                </Td>
              </tr>
            ))}
          </tbody>
        </BoardTable>
      )}

      {her && (
        <>
          <SectionLabel as="h3" id="match-with">
            Match {her.pilotId} with
          </SectionLabel>
          {screen.doctors.length === 0 ? (
            <Small>No published doctors yet. Add one under Doctors.</Small>
          ) : (
            <BoardTable label={`Doctors for ${her.pilotId}`}>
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
                {forHer(screen.doctors, her.language).map((d) => (
                  <tr key={d.id}>
                    <Td>
                      <span className="font-bold">{d.name}</span>
                      {d.missing.length > 0 && (
                        <Small className="mt-0.5">Needs {d.missing.map((m) => MISSING[m] ?? m).join(", ")} under Doctors.</Small>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{d.languages || "–"}</Td>
                    <Td>{d.town ?? "–"}</Td>
                    <Td>
                      <span className="text-[12px] leading-[1.5] text-[#5A4236]">Stage 7</span>
                    </Td>
                    <Td>{d.active}</Td>
                    <Td align="right">
                      <SecondButton
                        onClick={() => setConfirming(d)}
                        disabled={pending || d.missing.length > 0}
                        aria-describedby="match-note"
                      >
                        Choose
                      </SecondButton>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </BoardTable>
          )}
          <Small>
            <span id="match-note">
              Choosing a doctor sends &ldquo;Meet your doctor&rdquo; (TP37) signed by you. If she later changes doctor, she is
              asked again before anything is shared (C3).
            </span>
          </Small>

          {confirming && (
            <div
              role="alertdialog"
              aria-labelledby="confirm-title"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#F6E0CC] bg-[#FFF8F0] px-[16px] py-[14px]"
            >
              <p id="confirm-title" className="text-[14px] text-[#4A352B]">
                Match <strong className="text-[#2C1810]">{her.pilotId}</strong> with{" "}
                <strong className="text-[#2C1810]">{confirming.name}</strong>?
              </p>
              <div className="flex gap-2">
                <SecondButton onClick={() => setConfirming(null)} disabled={pending}>
                  Cancel
                </SecondButton>
                <MainButton onClick={() => send(confirming)} disabled={pending} autoFocus>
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
