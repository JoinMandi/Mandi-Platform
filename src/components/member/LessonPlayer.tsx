"use client";

import { useEffect, useRef, useState } from "react";
import { useMemberT } from "@/components/member/MemberText";
import { markLessonWatched } from "@/server/actions/member";

export interface LessonItem {
  id: string;
  n: number;
  title: string;
  /** "6 min", or null. */
  length: string | null;
  videoUrl: string | null;
  state: "done" | "current" | "later";
}

const PLAYER =
  "relative flex items-center justify-center overflow-hidden rounded-[18px] bg-[linear-gradient(135deg,#FFE08A_0%,#FFB070_60%,#F47B4C_100%)]";

/**
 * TP26: the chosen lesson's player and the six lesson rows. A lesson with no
 * video shows "Coming soon" and can't be done; one played to the end is saved
 * as done. Opens on the lesson in the link (#lesson-1 after joining), else the
 * current one.
 */
export default function LessonPlayer({ lessons, initial, layout }: { lessons: LessonItem[]; initial: string; layout: "phone" | "computer" }) {
  const t = useMemberT();
  const [chosenId, setChosenId] = useState(initial);
  const [doneIds, setDoneIds] = useState(() => new Set(lessons.filter((l) => l.state === "done").map((l) => l.id)));
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const fromHash = window.location.hash.replace(/^#/, "");
    if (lessons.some((l) => l.id === fromHash)) setChosenId(fromHash);
  }, [lessons]);

  const chosen = lessons.find((l) => l.id === chosenId) ?? lessons[0];
  const computer = layout === "computer";
  const pill = chosen.length ? t("learn.pill", { n: chosen.n, length: chosen.length }) : t("learn.pillNoLength", { n: chosen.n });

  const ended = async () => {
    setPlaying(false);
    const result = await markLessonWatched(chosen.id);
    if (result.ok) setDoneIds((s) => new Set(s).add(chosen.id));
  };

  const player = (
    <div className={`${PLAYER} ${computer ? "h-[380px]" : "h-[150px]"}`}>
      {chosen.videoUrl && playing ? (
        <video ref={video} src={chosen.videoUrl} controls autoPlay onEnded={ended} className="h-full w-full object-cover" />
      ) : chosen.videoUrl ? (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={t("learn.play", { n: chosen.n })}
          className={`flex items-center justify-center rounded-full bg-cream shadow-warm-lg ${computer ? "h-[84px] w-[84px]" : "h-[58px] w-[58px]"}`}
        >
          <svg viewBox="0 0 24 24" className={computer ? "ml-1 h-9 w-9" : "ml-0.5 h-6 w-6"} aria-hidden>
            <path d="M7 4.5v15l12.5-7.5Z" fill="#B8431F" />
          </svg>
        </button>
      ) : (
        <p className={`font-bold text-brown ${computer ? "text-2xl" : "text-lg"}`}>{t("learn.comingSoon")}</p>
      )}
      {!playing && (
        <span className="absolute bottom-3 left-3 rounded-full bg-cream px-3 py-1 text-xs font-bold text-brown">{pill}</span>
      )}
    </div>
  );

  const rows = (
    <ol className="flex flex-col gap-2">
      {lessons.map((l) => {
        const state = doneIds.has(l.id) ? "done" : l.id === chosen.id ? "current" : "later";
        return (
          <li key={l.id} id={computer ? undefined : l.id} className="scroll-mt-6">
            <button
              type="button"
              onClick={() => {
                setChosenId(l.id);
                setPlaying(false);
              }}
              aria-current={l.id === chosen.id ? "true" : undefined}
              className={`flex w-full items-center gap-3 rounded-[16px] bg-white p-3 text-left shadow-[0_4px_14px_rgba(201,74,43,0.08)] ${
                state === "current" ? "ring-2 ring-[#F47B4C]" : ""
              }`}
            >
              <span
                className={`flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  state === "done" ? "bg-mandi-bar text-brown" : state === "current" ? "bg-[#FFF0D2] text-terra" : "bg-cream-soft text-brown-soft"
                }`}
              >
                {state === "done" ? (
                  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-label={t("learn.done")}>
                    <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="#2C1810" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  l.n
                )}
              </span>
              <span className="text-[13px] font-semibold text-brown">
                {l.title}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );

  return computer ? (
    <div className="flex items-start gap-8">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div>
          <h1 className="text-[30px] font-bold leading-tight text-brown">{t("learn.title")}</h1>
          <p className="mt-1 text-[15px] text-brown-deep">{t("learn.line")}</p>
        </div>
        {player}
      </div>
      <div className="w-[320px] flex-shrink-0 pt-[70px]">{rows}</div>
    </div>
  ) : (
    <div className="flex flex-col gap-4 px-4 pt-4">
      {player}
      {rows}
    </div>
  );
}
