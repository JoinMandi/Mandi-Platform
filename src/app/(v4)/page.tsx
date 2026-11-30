"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import { questions } from "@/lib/domain/questions";
import { buildQuilt } from "@/lib/domain/quilt";
import { startHref } from "@/lib/domain/resume";
import { loadProgress } from "@/lib/questionnaire-progress";

function SeenPill({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-cream-soft px-3 py-1.5 text-xs font-bold text-brown">
      {label}
    </span>
  );
}

/** The language she is reading in; opens /language to change it. */
function LanguageLink() {
  const { t, i18n } = useTranslation("common");
  const tag = (i18n.language?.slice(0, 2) || "en").toUpperCase();
  return (
    <Link
      href="/language"
      aria-label={t("v4.language.title")}
      className="flex-shrink-0 rounded-full bg-brown-warm px-3 py-1.5 text-xs font-bold text-cream-soft transition-opacity hover:opacity-90"
    >
      {tag} ▾
    </Link>
  );
}

function FreeList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-3">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-sm leading-relaxed text-brown-soft">
          <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function V4Landing() {
  const { t } = useTranslation("common");
  const free = [1, 2, 3, 4].map((n) => t(`v4.landing.free${n}`));
  // The full 56-patch blanket, as a preview of what she will stitch.
  const patches = useMemo(() => buildQuilt(questions), []);
  // Back with C1 given on this device and answers saved: straight to TP15
  // "Welcome back" on /questionnaire, not the consent screen again.
  const [start, setStart] = useState<"/consent" | "/questionnaire">("/consent");
  useEffect(() => {
    try {
      setStart(
        startHref({
          hasC1: !!localStorage.getItem("mandi-consent"),
          hasDeviceAnswers: loadProgress() !== null,
          hasServerRun: !!localStorage.getItem("mandi-resume-token"),
        }),
      );
    } catch {
      /* storage unavailable: consent first */
    }
  }, []);

  return (
    <div className="min-h-screen bg-cream">
      {/* ── Phone and tablet (below 1024 px) ── */}
      <div className="lg:hidden">
        <header className="relative overflow-hidden bg-mandi-hero">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-white/30 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-white/20 blur-3xl" />

          <div className="relative mx-auto max-w-7xl px-5 pb-10 pt-5 sm:px-10">
            <div className="flex items-center justify-between gap-3">
              <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} className="h-8 w-auto" priority />
              <div className="flex items-center gap-2">
                <SeenPill label={t("v4.landing.seen")} />
                <LanguageLink />
              </div>
            </div>

            <h1 className="mt-6 max-w-3xl font-display text-4xl font-bold leading-[1.05] text-brown sm:text-6xl">
              {t("v4.landing.talk")}
            </h1>
            <p className="mt-3 max-w-2xl text-base font-semibold text-brown sm:text-xl">
              {t("v4.landing.sub")}
            </p>
          </div>
        </header>

        <main className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-10">
          <p className="max-w-xl text-lg leading-relaxed text-brown-deep">
            {t("v4.landing.body")}
          </p>

          <aside className="rounded-3xl bg-mandi-card p-5 sm:p-6">
            <p className="font-display text-lg font-bold text-brown">
              {t("v4.landing.freeTitle")}
            </p>
            <FreeList items={free} />
          </aside>

          <div className="flex flex-col gap-3">
            <Link
              href={start}
              className="block rounded-full bg-mandi-button px-10 py-4 text-center text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)]"
            >
              {t("v4.landing.start")}
            </Link>
            <p className="text-center text-sm text-brown-soft">
              {t("v4.landing.member")}{" "}
              <Link href="/auth/login" className="font-semibold underline">
                {t("v4.landing.signIn")}
              </Link>
            </p>
          </div>
        </main>
      </div>

      {/* ── Computer (1024 px and wider) ── */}
      <div className="relative hidden lg:block">
        <div aria-hidden className="absolute inset-x-0 top-0 h-[520px] bg-mandi-band" />

        <header className="relative mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-14 py-[22px]">
          <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} className="h-auto w-[110px]" priority />
          <div className="flex items-center gap-3">
            <SeenPill label={t("v4.landing.seen")} />
            <LanguageLink />
            <Link
              href="/auth/login"
              aria-label={`${t("v4.landing.member")} ${t("v4.landing.signIn")}`}
              className="rounded-full border-2 border-brown-warm bg-white px-5 py-1.5 text-sm font-bold text-brown transition-colors hover:bg-cream-soft"
            >
              {t("v4.landing.signIn")}
            </Link>
          </div>
        </header>

        <main className="relative mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_460px] items-start gap-14 px-14 pb-16 pt-10">
          <div className="flex flex-col pt-6">
            <h1 className="font-display text-[62px] font-bold leading-[1.02] text-brown">
              {t("v4.landing.talk")}
            </h1>
            <p className="mt-5 max-w-2xl text-[23px] font-semibold leading-snug text-brown">
              {t("v4.landing.sub")}
            </p>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-brown-deep">
              {t("v4.landing.body")}
            </p>
            <div className="mt-8">
              <Link
                href={start}
                className="inline-block rounded-full bg-cream px-10 py-4 text-base font-bold text-brown shadow-warm-lg transition-transform hover:scale-[1.02]"
              >
                {t("v4.landing.start")}
              </Link>
            </div>
          </div>

          <aside className="w-[460px] rounded-[26px] bg-cream p-[26px] shadow-warm-lg">
            <div aria-hidden className="mx-auto w-[227px]">
              <Quilt patches={patches} answered={patches.length} />
            </div>
            <p className="mt-6 font-display text-lg font-bold text-brown">
              {t("v4.landing.freeTitle")}
            </p>
            <FreeList items={free} />
          </aside>
        </main>
      </div>
    </div>
  );
}
