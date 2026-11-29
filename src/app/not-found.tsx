"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";

/** Every 404, including paths the site allowlist turns away (middleware). */
export default function NotFound() {
  const { t } = useTranslation("common");
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream px-5 py-16 text-brown">
      <div className="max-w-md text-center">
        <p className="text-[11px] font-bold tracking-[0.3em] text-terra sm:text-xs">404</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight sm:text-4xl">
          {t("notFound.title")}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-brown-soft">{t("notFound.body")}</p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-full bg-brown px-7 py-3.5 text-sm font-bold text-cream no-underline transition-transform hover:-translate-y-0.5"
        >
          {t("notFound.home")}
        </Link>
      </div>
    </main>
  );
}
