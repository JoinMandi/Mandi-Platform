"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { MatchedItem } from "@/lib/types/models";
import type { RecordResult } from "@/server/appointments";
import { recordAppointmentAction } from "@/server/actions/appointments";
import { BoardTable, MainButton, SecondButton, Small, Td, Th, Window } from "@/components/admin/board";

const ERRORS: Record<Extract<RecordResult, { ok: false }>["error"], string> = {
  notFound: "That pilot ID was not found.",
  notMatched: "She isn't matched with a doctor, or she cancelled.",
  kind: "Choose first, follow-up or 15-minute.",
  when: "Enter a real date and time.",
  past: "That time has passed. Enter a time in the future.",
  noAccount: "She has no account yet, so her card can't show. Ask Busi to check.",
  failed: "That didn't work. Nothing was saved. Please try again.",
};

const KINDS = [
  { value: "first", label: "First (30 min)" },
  { value: "follow_up", label: "Follow-up (15 min)" },
  { value: "quick", label: "15-minute (sooner)" },
] as const;

const INPUT = "rounded-[10px] border border-[#F6D9BF] bg-white px-2 py-1.5 text-[13px] text-[#2C1810]";

/**
 * /admin/matching, Stage 7a: the team records an appointment for a matched
 * woman (SAST date and time, and the kind). Her doctor gets the new
 * appointment email (TP47) and her appointment card shows.
 */
export default function RecordAppointment({ matched }: { matched: MatchedItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState<string>("first");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const choose = (pilotId: string, hasNext: boolean) => {
    setOpen(pilotId === open ? null : pilotId);
    setKind(hasNext ? "follow_up" : "first");
    setDay("");
    setTime("");
    setNotice(null);
  };

  const save = (pilotId: string) => {
    start(async () => {
      const result = await recordAppointmentAction({ pilotId, kind, day, time });
      if (result.ok) {
        setNotice({
          ok: true,
          text: result.emailQueued
            ? `Saved for ${result.pilotId}. ${result.doctorName} gets the new appointment email; her card shows now.`
            : `Saved for ${result.pilotId}; her card shows now. ${result.doctorName} has no appointment email, so none was sent: add one under Doctors.`,
        });
        setOpen(null);
      } else {
        setNotice({ ok: false, text: ERRORS[result.error] });
      }
      router.refresh();
    });
  };

  return (
    <Window labelledBy="appointments-title" title="Record an appointment" summary={`${matched.length} matched`}>
      {notice && (
        <p role="status" className={`rounded-[12px] px-[14px] py-[10px] text-[13px] font-semibold ${notice.ok ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"}`}>
          {notice.text}
        </p>
      )}
      {matched.length === 0 ? (
        <Small>No one is matched yet.</Small>
      ) : (
        <BoardTable label="Matched women">
          <thead>
            <tr>
              <Th>Pilot ID</Th>
              <Th>Doctor</Th>
              <Th>Step</Th>
              <Th>Next appointment</Th>
              <Th>
                <span className="sr-only">Record</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {matched.map((m) => (
              <tr key={m.pilotId} className={m.pilotId === open ? "bg-[#FFF8F0]" : undefined}>
                <Td className="font-bold">{m.pilotId}</Td>
                <Td>
                  {m.doctorName}
                  {!m.doctorEmail && <Small className="mt-0.5">No appointment email under Doctors.</Small>}
                </Td>
                <Td>{m.step}</Td>
                <Td className="whitespace-nowrap">{m.next ?? "–"}</Td>
                <Td align="right">
                  {m.pilotId === open ? (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)} className={INPUT}>
                        {KINDS.map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <input type="date" aria-label="Date (SAST)" value={day} onChange={(e) => setDay(e.target.value)} className={INPUT} />
                      <input type="time" aria-label="Time (SAST)" step={300} value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
                      <SecondButton onClick={() => setOpen(null)} disabled={pending}>
                        Cancel
                      </SecondButton>
                      <MainButton onClick={() => save(m.pilotId)} disabled={pending || !day || !time}>
                        {pending ? "Saving…" : "Save"}
                      </MainButton>
                    </div>
                  ) : (
                    <SecondButton onClick={() => choose(m.pilotId, Boolean(m.next))} disabled={pending}>
                      Record
                    </SecondButton>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </BoardTable>
      )}
      <Small>Times are South African time. Booking stays in the doctor&apos;s own system; this records it in Mandi.</Small>
    </Window>
  );
}
