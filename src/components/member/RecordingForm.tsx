"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { M_MAIN } from "@/components/member/kit";
import { useMemberT } from "@/components/member/MemberText";
import { giveRecordingAndBook } from "@/server/actions/her-doctor";

/**
 * TP39: one tick box, unticked; "Continue to booking" stays disabled until it
 * is ticked. Saves C4, then opens her doctor's booking link in a new tab.
 * The tab is opened on the click itself (so no pop-up blocker stops it) and
 * pointed at the link once C4 is saved; with no link it closes and she sees
 * "Dr [Name]'s team will contact you".
 */
export default function RecordingForm() {
  const t = useMemberT();
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const go = () => {
    if (!agreed) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setFailed(false);
    start(async () => {
      const res = await giveRecordingAndBook(true);
      if (!res.ok) {
        tab?.close();
        setFailed(true);
        return;
      }
      if (res.url && tab) {
        tab.location.href = res.url;
        router.push("/my-journey/doctor");
      } else if (res.url) {
        window.location.href = res.url;
      } else {
        tab?.close();
        router.push("/my-journey/doctor?asked=1");
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-start gap-3 rounded-[16px] bg-white px-4 py-[14px] text-[15px] text-brown shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-5 w-5 flex-shrink-0 accent-[#B8431F]"
        />
        <span>{t("doctor.recording.tick")}</span>
      </label>
      {failed && (
        <p role="alert" className="text-sm font-semibold text-terra">
          {t("doctor.recording.failed")}
        </p>
      )}
      <button type="button" onClick={go} disabled={!agreed || pending} className={M_MAIN}>
        {t("doctor.recording.continue")}
      </button>
    </div>
  );
}
