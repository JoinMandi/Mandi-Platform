"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import NavBar from "@/components/NavBar";

/** TP29: what she keeps after "Not now", and the way back in. */
export default function KeepPage() {
  const { t } = useTranslation("common");
  return (
    <>
      <NavBar />
      <main className="min-h-screen bg-cream">
        <div className="mx-auto max-w-md px-6 py-12">
          <h1 className="font-display text-2xl text-brown">{t("join.keep.title")}</h1>
          <p className="mt-1 text-sm text-brown-soft">{t("join.keep.body")}</p>
          <ul className="mt-5 space-y-2 rounded-3xl bg-cream-soft p-5 text-sm text-brown">
            {[1, 2, 3].map((n) => (
              <li key={n}>{t(`join.keep.have${n}`)}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-brown-soft">{t("join.keep.changeMind")}</p>
          <div className="mt-6 flex gap-3">
            <Link href="/roadmap" className="flex-1 rounded-full bg-terra-dark px-5 py-3 text-center text-sm font-semibold text-cream">
              {t("join.keep.back")}
            </Link>
            <Link href="/summary" className="flex-1 rounded-full border border-brown/30 px-5 py-3 text-center text-sm text-brown">
              {t("join.keep.download")}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
