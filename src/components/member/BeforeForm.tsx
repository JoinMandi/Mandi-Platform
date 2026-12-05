"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { M_LINK, M_MAIN, M_OUTLINE } from "@/components/member/kit";
import { useMemberT } from "@/components/member/MemberText";
import { EXTRA_CHOICES, type ExtraAnswer, type ExtraQuestion } from "@/lib/domain/extra-questions";
import {
  FAMILY_CHOICES,
  HORMONE_CHOICES,
  LAST_TESTS,
  MAX_MEDICINES,
  type IntakeAnswers,
  type IntakeMedicine,
  type IntakeText,
} from "@/lib/domain/intake";
import { sendBeforeConsultation } from "@/server/actions/her-doctor";

/** Labels 13 px bold; inputs radius 12, border 2 px #F6D9BF. */
const LABEL = "text-[13px] font-bold text-brown lg:text-sm";
const INPUT =
  "w-full rounded-[12px] border-2 border-cream-deep bg-white px-3 py-2.5 text-[15px] text-brown placeholder:text-brown-muted focus:border-[#F7A267] focus:outline-none disabled:bg-cream";
const PILL = "rounded-full border-[1.5px] px-[14px] py-2 text-[13px] font-semibold";
const PILL_OFF = "border-cream-deep bg-white text-brown";
const PILL_ON = "border-[#F47B4C] bg-mandi-bar text-brown";

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * TP46: twelve optional questions in the board's order; "Send to Dr [Name]" or
 * skip. Stage 7c: her doctor's extra questions follow, when the flag is on.
 */
export default function BeforeForm({
  initial,
  doctor,
  editable,
  extraQuestions = [],
}: {
  initial: IntakeAnswers;
  doctor: string;
  editable: boolean;
  extraQuestions?: ExtraQuestion[];
}) {
  const t = useMemberT();
  const router = useRouter();
  const [a, setA] = useState<IntakeAnswers>(() => ({
    ...initial,
    medicines: initial.medicines.length > 0 ? initial.medicines : [{ name: "", dose: "", often: "" }],
  }));
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const off = !editable || pending;

  const text = (key: IntakeText, rows = 2) => (
    <label className="flex flex-col gap-1.5">
      <span className={LABEL}>{t(`doctor.before.${key}`)}</span>
      <textarea rows={rows} value={a[key]} disabled={off} onChange={(e) => setA({ ...a, [key]: e.target.value })} className={`${INPUT} resize-y`} />
    </label>
  );

  const setMed = (i: number, patch: Partial<IntakeMedicine>) =>
    setA({ ...a, medicines: a.medicines.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  const setExtra = (id: ExtraQuestion["id"], patch: ExtraAnswer) =>
    setA({ ...a, extra: { ...a.extra, [id]: { ...a.extra[id], ...patch } } });

  const send = () => {
    setNote(null);
    start(async () => {
      const res = await sendBeforeConsultation(a);
      if (res.ok) {
        setNote({ ok: true, text: t("doctor.before.sent", { doctor }) });
        router.refresh();
      } else {
        setNote({ ok: false, text: t(res.error === "closed" ? "doctor.before.closed" : "doctor.before.failed") });
      }
    });
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {text("goingOn", 3)}
      {text("treatTogether", 3)}

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("doctor.before.medicines")}</legend>
        {a.medicines.map((m, i) => (
          <div key={i} className="grid grid-cols-[1.4fr_1fr_1fr_auto] items-center gap-2">
            <input aria-label={t("doctor.before.medName")} placeholder={t("doctor.before.medName")} value={m.name} disabled={off} onChange={(e) => setMed(i, { name: e.target.value })} className={INPUT} />
            <input aria-label={t("doctor.before.medDose")} placeholder={t("doctor.before.medDose")} value={m.dose} disabled={off} onChange={(e) => setMed(i, { dose: e.target.value })} className={INPUT} />
            <input aria-label={t("doctor.before.medOften")} placeholder={t("doctor.before.medOften")} value={m.often} disabled={off} onChange={(e) => setMed(i, { often: e.target.value })} className={INPUT} />
            <button
              type="button"
              disabled={off || a.medicines.length === 1}
              onClick={() => setA({ ...a, medicines: a.medicines.filter((_, j) => j !== i) })}
              className="px-1 text-lg font-bold text-brown-soft disabled:invisible"
              aria-label={t("doctor.before.remove")}
            >
              ×
            </button>
          </div>
        ))}
        {a.medicines.length < MAX_MEDICINES && (
          <button
            type="button"
            disabled={off}
            onClick={() => setA({ ...a, medicines: [...a.medicines, { name: "", dose: "", often: "" }] })}
            className={`${M_LINK} self-start text-[13px]`}
          >
            {t("doctor.before.addAnother")}
          </button>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("doctor.before.hormones")}</legend>
        <div className="flex flex-wrap gap-2">
          {HORMONE_CHOICES.map((h) => {
            const on = a.hormones.includes(h);
            return (
              <button key={h} type="button" aria-pressed={on} disabled={off} onClick={() => setA({ ...a, hormones: toggle(a.hormones, h) })} className={`${PILL} ${on ? PILL_ON : PILL_OFF}`}>
                {t(`doctor.before.hormone.${h}`)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {text("allergies")}
      {text("lastPeriod")}
      {text("pregnancies")}

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("doctor.before.family")}</legend>
        <div className="flex flex-wrap gap-2">
          {FAMILY_CHOICES.map((f) => {
            const on = a.family.includes(f);
            return (
              <button key={f} type="button" aria-pressed={on} disabled={off} onClick={() => setA({ ...a, family: toggle(a.family, f) })} className={`${PILL} ${on ? PILL_ON : PILL_OFF}`}>
                {t(`doctor.before.familyChoice.${f}`)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {text("motherAge", 1)}

      <fieldset className="flex flex-col gap-2">
        <legend className={`${LABEL} mb-1.5`}>{t("doctor.before.lastTests")}</legend>
        <div className="grid grid-cols-2 gap-3">
          {LAST_TESTS.map((k) => (
            <label key={k} className="flex flex-col gap-1">
              <span className="text-[13px] text-brown-deep">{t(`doctor.before.test.${k}`)}</span>
              <input
                inputMode="numeric"
                maxLength={4}
                placeholder={t("doctor.before.year")}
                value={a.lastTests[k] ?? ""}
                disabled={off}
                onChange={(e) => setA({ ...a, lastTests: { ...a.lastTests, [k]: e.target.value.replace(/\D/g, "") } })}
                className={INPUT}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>{t("doctor.before.medicalAid")}</span>
          <input value={a.medicalAid} disabled={off || a.selfPay} onChange={(e) => setA({ ...a, medicalAid: e.target.value })} className={INPUT} />
        </label>
        <button
          type="button"
          aria-pressed={a.selfPay}
          disabled={off}
          onClick={() => setA({ ...a, selfPay: !a.selfPay, medicalAid: a.selfPay ? a.medicalAid : "" })}
          className={`${PILL} self-start ${a.selfPay ? PILL_ON : PILL_OFF}`}
        >
          {t("doctor.before.selfPay")}
        </button>
      </div>

      {extraQuestions.length > 0 && (
        <fieldset className="flex flex-col gap-4 rounded-[16px] bg-white px-4 py-4 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
          <legend className="sr-only">{t("doctor.before.extra.heading", { doctor })}</legend>
          <p aria-hidden className="text-[13px] font-bold tracking-[2px] text-terra">
            {t("doctor.before.extra.heading", { doctor }).toUpperCase()}
          </p>
          {extraQuestions.map((q) => {
            const ans = a.extra[q.id] ?? {};
            return (
              <div key={q.id} className="flex flex-col gap-2">
                <span className={LABEL} id={`extra-${q.id}`}>
                  {t(`doctor.before.extra.${q.id}.question`)}
                </span>
                {q.kind === "choice" && (
                  <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`extra-${q.id}`}>
                    {EXTRA_CHOICES.map((c) => {
                      const on = ans.choice === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={on}
                          disabled={off}
                          onClick={() => setExtra(q.id, { choice: on ? undefined : c })}
                          className={`${PILL} ${on ? PILL_ON : PILL_OFF}`}
                        >
                          {t(`doctor.before.extra.choice.${c}`)}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  aria-labelledby={`extra-${q.id}`}
                  placeholder={t(`doctor.before.extra.${q.id}.detail`)}
                  maxLength={200}
                  value={ans.detail ?? ""}
                  disabled={off}
                  onChange={(e) => setExtra(q.id, { detail: e.target.value })}
                  className={INPUT}
                />
              </div>
            );
          })}
        </fieldset>
      )}

      {text("anythingElse", 3)}

      {note && (
        <p role={note.ok ? "status" : "alert"} className={`rounded-[12px] px-4 py-3 text-sm font-semibold ${note.ok ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"}`}>
          {note.text}
        </p>
      )}
      {editable && (
        <div className="flex flex-col gap-3 lg:flex-row">
          <button type="submit" disabled={pending} className={M_MAIN}>
            {t("doctor.before.send", { doctor })}
          </button>
          <Link href="/my-journey" className={M_OUTLINE}>
            {t("doctor.before.skip")}
          </Link>
        </div>
      )}
      <p className="text-[13px] text-brown-soft">{t("doctor.before.sharing")}</p>
    </form>
  );
}
