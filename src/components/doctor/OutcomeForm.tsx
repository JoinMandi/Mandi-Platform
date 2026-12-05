"use client";

import { useState, useTransition } from "react";
import {
  ATTENDED,
  CHANGED,
  FREQUENCIES,
  MAX_TREATMENT_ROWS,
  READ_SUMMARY,
  REFERRED_TO,
  TREATMENT_MAX,
  canSendOutcome,
  type Frequency,
} from "@/lib/domain/outcome";
import { sendOutcomeAction } from "@/server/actions/doctor-side";

type Text = (key: string) => string;
type Row = { treatment: string; frequency: Frequency; startsOn: string };

const PILL = "rounded-full border-[1.5px] px-[14px] py-2 text-[13px] font-semibold";
const ON = "border-[#F47B4C] bg-mandi-bar text-brown";
const OFF = "border-cream-deep bg-white text-brown";
const INPUT = "rounded-[12px] border-2 border-cream-deep bg-white px-3 py-2 text-sm text-brown focus:border-[#F7A267] focus:outline-none";
const LABEL = "text-[13px] font-bold text-brown";

function Pills<T extends string>({ name, choices, value, onPick, text }: { name: string; choices: readonly T[]; value: T[]; onPick: (v: T) => void; text: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={name}>
      {choices.map((c) => (
        <button key={c} type="button" aria-pressed={value.includes(c)} onClick={() => onPick(c)} className={`${PILL} ${value.includes(c) ? ON : OFF}`}>
          {text(c)}
        </button>
      ))}
    </div>
  );
}

/**
 * TP51: the doctor's outcome. "Send outcome" stays disabled until attendance
 * and the six-week follow-up date and time are filled (canSendOutcome).
 * Strings arrive as a flat map from the page: `strings[key]`.
 */
export default function OutcomeForm({ token, strings }: { token: string; strings: Record<string, string> }) {
  const t: Text = (k) => strings[k] ?? k;
  const [attended, setAttended] = useState<string | null>(null);
  const [read, setRead] = useState<string | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([{ treatment: "", frequency: "daily", startsOn: "" }]);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [referred, setReferred] = useState<string | null>(null);
  const [fee, setFee] = useState("");
  const [useful, setUseful] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [sent, setSent] = useState(false);

  const ready = canSendOutcome({ attended, followUpDay: day, followUpTime: time });

  const send = () => {
    setMsg(null);
    start(async () => {
      const res = await sendOutcomeAction(token, {
        attended,
        readSummary: read,
        changed,
        treatments: rows,
        followUpDay: day,
        followUpTime: time,
        referredTo: referred,
        feeRand: fee,
        usefulness: useful,
      });
      if (res.ok) {
        setSent(true);
        setMsg({ ok: true, text: t("sent") });
      } else {
        setMsg({ ok: false, text: t(res.error === "rateLimited" ? "rateLimited" : res.error === "gone" ? "gone" : `error.${res.error}`) });
      }
    });
  };

  if (sent && msg) {
    return (
      <p role="status" className="rounded-[14px] bg-[#DCEBD9] px-5 py-4 text-[15px] font-semibold text-[#1E4620]">
        {msg.text}
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) send();
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("attended")}</legend>
        <Pills name={t("attended")} choices={ATTENDED} value={attended ? [attended as never] : []} onPick={(v) => setAttended(v)} text={(v) => t(`attendedChoice.${v}`)} />
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("read")}</legend>
        <Pills name={t("read")} choices={READ_SUMMARY} value={read ? [read as never] : []} onPick={(v) => setRead(v)} text={(v) => t(`readChoice.${v}`)} />
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("changed")}</legend>
        <Pills
          name={t("changed")}
          choices={CHANGED}
          value={changed as never[]}
          onPick={(v) => setChanged((c) => (c.includes(v) ? c.filter((x) => x !== v) : v === "nothing" ? ["nothing"] : [...c.filter((x) => x !== "nothing"), v]))}
          text={(v) => t(`changedChoice.${v}`)}
        />
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("plan")}</legend>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-center">
            <input aria-label={t("planTreatment")} placeholder={t("planTreatment")} maxLength={TREATMENT_MAX} value={r.treatment} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, treatment: e.target.value } : x)))} className={INPUT} />
            <select aria-label={t("planOften")} value={r.frequency} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, frequency: e.target.value as Frequency } : x)))} className={INPUT}>
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {t(`frequency.${f}`)}
                </option>
              ))}
            </select>
            <input type="date" aria-label={t("planStart")} value={r.startsOn} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, startsOn: e.target.value } : x)))} className={INPUT} />
            <button type="button" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t("remove")} className="px-1 text-lg font-bold text-brown-soft disabled:invisible">
              ×
            </button>
          </div>
        ))}
        {rows.length < MAX_TREATMENT_ROWS && (
          <button type="button" onClick={() => setRows([...rows, { treatment: "", frequency: "daily", startsOn: "" }])} className="self-start text-[13px] font-semibold text-terra">
            {t("addAnother")}
          </button>
        )}
        <p className="text-[12px] text-brown-soft">{t("planNote")}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-2 rounded-[16px] border-2 border-[#F47B4C] bg-[#FFF5DA] px-4 py-3">
        <legend className="px-1 text-[13px] font-bold text-terra">{t("followUp")}</legend>
        <p className="text-[13px] text-brown-deep">{t("followUpHint")}</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-brown-deep">
            {t("date")}
            <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-brown-deep">
            {t("time")}
            <input type="time" required step={300} value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
          </label>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("referred")}</legend>
        <Pills name={t("referred")} choices={REFERRED_TO} value={referred ? [referred as never] : []} onPick={(v) => setReferred(v)} text={(v) => t(`referredChoice.${v}`)} />
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>{t("fee")}</span>
        <input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value.replace(/\D/g, "").slice(0, 6))} className={`${INPUT} w-40`} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("useful")}</legend>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-pressed={useful === n} onClick={() => setUseful(n)} className={`${PILL} w-11 ${useful === n ? ON : OFF}`}>
              {n}
            </button>
          ))}
        </div>
      </fieldset>

      {msg && (
        <p role="alert" className="rounded-[12px] bg-[#FFF0D2] px-4 py-3 text-sm font-semibold text-[#7A4A12]">
          {msg.text}
        </p>
      )}
      <button type="submit" disabled={!ready || pending} className="self-start rounded-full bg-mandi-button px-6 py-3 text-[15px] font-bold text-brown disabled:opacity-50">
        {t("send")}
      </button>
    </form>
  );
}
