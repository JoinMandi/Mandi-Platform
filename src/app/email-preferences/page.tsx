"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";

/**
 * Where "Stop these emails", "Manage what we send you" and the
 * List-Unsubscribe header point. A placeholder until Stage 8 builds My
 * reminders: no sign-in, nothing read from the link, a person stops them.
 */
export default function EmailPreferencesPage() {
  const { t } = useTranslation("common");
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream px-5 py-16 text-brown">
      <div className="max-w-md text-center">
        <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">
          {t("emailPreferences.title")}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-brown-soft">{t("emailPreferences.body")}</p>
        <p className="mt-3 text-base leading-relaxed text-brown-soft">{t("emailPreferences.how")}</p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-full bg-brown px-7 py-3.5 text-sm font-bold text-cream no-underline transition-transform hover:-translate-y-0.5"
        >
          {t("emailPreferences.back")}
        </Link>
      </div>
    </main>
  );
}
