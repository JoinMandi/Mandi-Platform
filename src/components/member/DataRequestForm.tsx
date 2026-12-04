"use client";

import { useState, useTransition } from "react";
import { M_MAIN } from "@/components/member/kit";
import { useMemberT } from "@/components/member/MemberText";
import { DATA_REQUEST_DETAILS_MAX, DATA_REQUEST_KINDS, takesDetails, type DataRequestKind } from "@/lib/domain/member";
import { sendDataRequest } from "@/server/actions/member";

/** TP72: four options; a text box only for "Correct something" and "I object". */
export default function DataRequestForm({ initial, officerLine }: { initial: DataRequestKind | null; officerLine: string }) {
  const t = useMemberT();
  const [kind, setKind] = useState<DataRequestKind | null>(initial);
  const [details, setDetails] = useState("");
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    if (!kind) {
      setNote({ kind: "error", text: t("data.choose") });
      return;
    }
    start(async () => {
      const result = await sendDataRequest({ kind, details });
      if (result.ok) setNote({ kind: "ok", text: t("data.sent", { date: result.date, by: result.by }) });
      else setNote({ kind: "error", text: t(result.error === "choose" ? "data.choose" : "data.error") });
    });
  };

  if (note?.kind === "ok") {
    return (
      <p role="status" className="rounded-[16px] bg-mandi-card p-4 text-[15px] font-semibold text-brown">
        {note.text}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] font-bold text-brown">{t("data.what")}</p>
      <div role="radiogroup" aria-label={t("data.what")} className="flex flex-col gap-2">
        {DATA_REQUEST_KINDS.map((k) => {
          const on = k === kind;
          return (
            <div key={k} className="flex flex-col gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setKind(k)}
                className={`rounded-[16px] border-2 px-[14px] py-[13px] text-left text-[15px] font-semibold text-brown ${
                  on ? "border-[#F47B4C] bg-mandi-option" : "border-cream-deep bg-white"
                }`}
              >
                {t(`data.kind.${k}`)}
              </button>
              {on && takesDetails(k) && (
                <label className="flex flex-col gap-1 text-[13px] font-semibold text-brown">
                  {t(k === "correct" ? "data.detailsCorrect" : "data.detailsObject")}
                  <textarea
                    value={details}
                    maxLength={DATA_REQUEST_DETAILS_MAX}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={4}
                    className="rounded-[14px] border-2 border-cream-deep bg-white p-3 text-[15px] font-normal text-brown focus:border-[#F47B4C] focus:outline-none"
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[13px] text-brown-soft">{officerLine}</p>
      <div aria-live="polite">{note && <p className="text-sm font-semibold text-terra">{note.text}</p>}</div>
      <button type="button" onClick={send} disabled={pending} className={M_MAIN}>
        {pending ? t("data.sending") : t("data.send")}
      </button>
    </div>
  );
}
