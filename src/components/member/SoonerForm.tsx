"use client";

import { useState, useTransition } from "react";
import { M_LINK, M_MAIN } from "@/components/member/kit";
import { useMemberT } from "@/components/member/MemberText";
import { SOONER_NOTE_MAX, SOONER_REASONS, type SoonerReason } from "@/lib/domain/appointments";
import { seeAnotherDoctor, seeSooner } from "@/server/actions/her-doctor";

const PILL = "rounded-full border-[1.5px] px-[14px] py-2 text-[13px] font-semibold";

/**
 * TP44b: what it's about (stored on her summary), then her doctor's 15-minute
 * link in a new tab. The tab opens on the click so no pop-up blocker stops it.
 */
export default function SoonerForm({ doctor }: { doctor: string }) {
  const t = useMemberT();
  const [reason, setReason] = useState<SoonerReason | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const choose = () => {
    if (!reason) {
      setMsg({ ok: false, text: t("doctor.sooner.pickReason") });
      return;
    }
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setMsg(null);
    start(async () => {
      const res = await seeSooner(reason, note);
      if (!res.ok) {
        tab?.close();
        setMsg({ ok: false, text: t("doctor.sooner.failed") });
      } else if (res.url) {
        if (tab) tab.location.href = res.url;
        else window.location.href = res.url;
      } else {
        tab?.close();
        setMsg({ ok: true, text: t("doctor.noLink", { doctor }) });
      }
    });
  };

  const another = () => {
    setMsg(null);
    start(async () => {
      const res = await seeAnotherDoctor();
      setMsg(res.ok ? { ok: true, text: t("doctor.sooner.anotherSent") } : { ok: false, text: t("doctor.sooner.failed") });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-bold text-brown lg:text-sm">{t("doctor.sooner.about")}</legend>
        <div className="flex flex-wrap gap-2">
          {SOONER_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={reason === r}
              onClick={() => setReason(r)}
              className={`${PILL} ${reason === r ? "border-[#F47B4C] bg-mandi-bar text-brown" : "border-cream-deep bg-white text-brown"}`}
            >
              {t(`doctor.sooner.reason.${r}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold text-brown">{t("doctor.sooner.note")}</span>
        <textarea
          rows={3}
          maxLength={SOONER_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full resize-y rounded-[12px] border-2 border-cream-deep bg-white px-3 py-2.5 text-[15px] text-brown focus:border-[#F7A267] focus:outline-none"
        />
      </label>
      <div className="rounded-[20px] bg-mandi-card px-4 py-[14px] text-[13px] text-brown-deep lg:text-sm">{t("doctor.sooner.card", { doctor })}</div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`rounded-[12px] px-4 py-3 text-sm font-semibold ${msg.ok ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"}`}>
          {msg.text}
        </p>
      )}
      <button type="button" onClick={choose} disabled={pending} className={M_MAIN}>
        {t("doctor.sooner.choose")}
      </button>
      <button type="button" onClick={another} disabled={pending} className={`${M_LINK} text-center text-[13px] lg:text-left`}>
        {t("doctor.sooner.another", { doctor })}
      </button>
    </div>
  );
}
