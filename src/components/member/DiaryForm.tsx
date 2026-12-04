"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { M_MAIN } from "@/components/member/kit";
import { useMemberT } from "@/components/member/MemberText";
import { saveDiary } from "@/server/actions/member";

export interface DiaryRow {
  item: string;
  name: string;
  everyDay: boolean;
  /** The four pill labels, in order 0–3. */
  choices: string[];
  /** What she saved earlier today, if anything. */
  value: number | null;
}

/** Choice pills: flex 1, centred, 12 px (computer 13), weight 600; chosen: the gradient. */
const PILL = "flex-1 rounded-full border-[1.5px] p-2 text-center text-xs font-semibold lg:p-[9px] lg:text-[13px]";
const PILL_OFF = "border-cream-deep bg-white text-brown";
const PILL_ON = "border-[#F47B4C] bg-mandi-bar text-brown";

/** TP25: mood, energy and sleep, then her six; "Save today" saves or updates today. */
export default function DiaryForm({ rows }: { rows: DiaryRow[] }) {
  const t = useMemberT();
  const router = useRouter();
  const [values, setValues] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(rows.map((r) => [r.item, r.value])),
  );
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (rows.some((r) => values[r.item] === null || values[r.item] === undefined)) {
      setNote({ kind: "error", text: t("diary.missing") });
      return;
    }
    setNote(null);
    start(async () => {
      const result = await saveDiary(values);
      if (result.ok) {
        setNote({ kind: "ok", text: t("diary.saved") });
        window.setTimeout(() => router.push("/my-journey"), 1500);
      } else {
        setNote({ kind: "error", text: t(result.error === "missing" ? "diary.missing" : "diary.error") });
      }
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-[10px] lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-4">
        {rows.map((r) => (
          <fieldset key={r.item} className="flex flex-col gap-[6px]">
            <legend className="mb-[6px] flex items-center gap-2 text-[13px] font-bold text-brown">
              {r.name}
              {r.everyDay && (
                <span className="rounded-full bg-[#FFF0D2] px-2 py-[2px] text-[10px] font-bold text-[#7A4A12]">{t("diary.everyDay")}</span>
              )}
            </legend>
            <div className="flex gap-[6px]">
              {r.choices.map((label, i) => {
                const on = values[r.item] === i;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setValues((v) => ({ ...v, [r.item]: i }))}
                    className={`${PILL} ${on ? PILL_ON : PILL_OFF}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div aria-live="polite" className="min-h-[1.25rem] text-sm font-semibold">
        {note && <p className={note.kind === "ok" ? "text-brown" : "text-terra"}>{note.text}</p>}
      </div>
      <button type="button" onClick={save} disabled={pending} className={M_MAIN}>
        {pending ? t("diary.saving") : t("diary.save")}
      </button>
    </div>
  );
}
