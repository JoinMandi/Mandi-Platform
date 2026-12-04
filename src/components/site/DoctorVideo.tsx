"use client";

import { useRef, useState } from "react";

const VIDEOS = {
  en: "/videos/mandi-for-doctors-en.mp4",
  af: "/videos/mandi-for-doctors-af.mp4",
} as const;

const POSTERS = {
  en: "/videos/mandi-for-doctors-en-poster.jpg",
  af: "/videos/mandi-for-doctors-af-poster.jpg",
} as const;

type VideoLanguage = keyof typeof VIDEOS;

const LANGUAGE_NAMES: Record<VideoLanguage, string> = {
  en: "English",
  af: "Afrikaans",
};

/**
 * Which cut each choice plays. The English version of the new cut has not
 * arrived yet, so English shows the Afrikaans video for now. When it does,
 * change `en: "af"` back to `en: "en"`.
 */
const SHOWN: Record<VideoLanguage, VideoLanguage> = {
  en: "af",
  af: "af",
};

/**
 * Inline doctor introduction. Before it starts, the poster sits behind a
 * cream play button and a length/language pill. The button starts the native
 * player; from then on the browser's own controls show.
 */
export default function DoctorVideo() {
  const [language, setLanguage] = useState<VideoLanguage>("en");
  const [startedSrc, setStartedSrc] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const shown = SHOWN[language];
  const src = VIDEOS[shown];
  const started = startedSrc === src;
  const standIn = shown !== language;

  function play() {
    setStartedSrc(src);
    void videoRef.current?.play().catch(() => {
      // Playback refused (e.g. autoplay rules): the native controls are
      // showing now, so she can start it from there.
    });
  }

  return (
    <figure id="video" className="w-full min-w-0 xl:flex-[999_1_560px]">
      <div className="relative overflow-hidden rounded-[18px] bg-brown shadow-[0_30px_60px_rgba(103,60,51,0.3)] sm:rounded-[22px]">
        <video
          key={src}
          ref={videoRef}
          src={src}
          poster={POSTERS[shown]}
          controls={started}
          preload="none"
          playsInline
          aria-label={`Mandi for doctors, in ${LANGUAGE_NAMES[shown]}`}
          className="aspect-video w-full bg-brown object-cover"
        />

        {!started && (
          <>
            <button
              type="button"
              onClick={play}
              aria-label="Play the video"
              className="absolute left-1/2 top-1/2 flex h-[58px] w-[58px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-cream shadow-[0_10px_30px_rgba(44,24,16,0.3)] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream sm:h-[84px] sm:w-[84px]"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="ml-[3px] h-[22px] w-[22px] sm:ml-[4px] sm:h-[32px] sm:w-[32px]"
              >
                <path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5Z" fill="#B8431F" />
              </svg>
            </button>

            <span className="pointer-events-none absolute bottom-4 left-4 rounded-full bg-cream px-[9px] py-[4px] text-[13px] font-bold text-brown sm:bottom-[24px] sm:left-[26px]">
              6 min · {LANGUAGE_NAMES[shown]}
            </span>
          </>
        )}

        <div
          role="group"
          aria-label="Video language"
          className="absolute right-4 top-4 z-10 flex gap-0.5 rounded-full border border-[#FFF5E6]/30 bg-[#2C1810]/55 p-1 text-[10px] font-bold backdrop-blur-sm sm:right-[26px] sm:top-[24px] sm:text-[13px]"
        >
          {(Object.keys(LANGUAGE_NAMES) as VideoLanguage[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              aria-pressed={language === code}
              className={`rounded-full px-2.5 py-1.5 sm:px-3.5 sm:py-2 ${
                language === code
                  ? "bg-sun text-brown"
                  : "bg-transparent text-[#FFF5E6]"
              }`}
            >
              {LANGUAGE_NAMES[code]}
            </button>
          ))}
        </div>
      </div>

      {standIn && (
        <p className="mt-3 text-sm font-bold leading-relaxed">
          This video is in Afrikaans; an English version is coming.
        </p>
      )}

      <figcaption className="mt-4 text-sm leading-relaxed">
        Five minutes on why menopause is hard to get right in South Africa, what
        Mandi does before she reaches you, and who pays for what.
      </figcaption>
    </figure>
  );
}
