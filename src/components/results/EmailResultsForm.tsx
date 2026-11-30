"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { emailMyResults } from "@/server/actions/results-email";
import type { ResultsEmailResult } from "@/lib/types/models";

type Lang = { code: string; label: string };

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-brown">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-terra-dark peer-focus-visible:ring-offset-2 ${
          checked ? "border-0 bg-mandi-button" : "border-cream-deep bg-white"
        }`}
      >
        {checked && (
          <svg width="13" height="13" viewBox="0 0 12 12" className="text-brown">
            <path d="M2 6.5l2.5 2.5L10 3" stroke="currentColor" strokeWidth="2" fill="none" />
          </svg>
        )}
      </span>
      <span>{children}</span>
    </label>
  );
}

/**
 * "Email me my results" (TP22b): her address, the PDF language, and two
 * ticks, both required (C6). Her answers stay on this device until she
 * sends this; the server builds the PDF from them and keeps nothing but the
 * consent row once the email has gone.
 */
export default function EmailResultsForm({
  answers,
  languages,
  pdfLang,
  onPdfLang,
}: {
  answers: Record<number, unknown> | null;
  languages: Lang[];
  pdfLang: string;
  onPdfLang: (code: string) => void;
}) {
  const { t } = useTranslation("common");
  const [email, setEmail] = useState("");
  const [tickResearch, setTickResearch] = useState(false);
  const [tickHear, setTickHear] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResultsEmailResult | null>(null);

  if (result?.ok) {
    return (
      <div role="status" className="mt-4 rounded-2xl bg-white/80 p-4">
        <p className="font-semibold text-brown">{t("roadmap.emailForm.sentTitle")}</p>
        <p className="mt-1 text-sm text-brown-soft">{t("roadmap.emailForm.sentBody")}</p>
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tickResearch || !tickHear) {
      setResult({ ok: false, error: "ticks" });
      return;
    }
    setPending(true);
    try {
      setResult(await emailMyResults({ email, lang: pdfLang, tickResearch, tickHear, answers }));
    } catch {
      setResult({ ok: false, error: "failed" });
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-4" noValidate>
      <fieldset>
        <legend className="text-xs font-semibold text-brown-soft">{t("roadmap.pdfLanguage")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {languages.map((l) => (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              aria-pressed={pdfLang === l.code}
              onClick={() => onPdfLang(l.code)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                pdfLang === l.code ? "bg-terra-dark text-cream" : "border border-cream-deep bg-white text-brown"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="results-email" className="block text-sm font-semibold text-brown">
          {t("roadmap.emailForm.emailLabel")}
        </label>
        <input
          id="results-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby="results-email-hint"
          className="mt-1 w-full max-w-sm rounded-2xl border border-brown/30 bg-white px-4 py-3 text-sm text-brown"
        />
        <p id="results-email-hint" className="mt-1 text-xs text-brown-soft">
          {t("roadmap.emailForm.emailHint")}
        </p>
      </div>

      <Tick checked={tickResearch} onChange={setTickResearch}>
        {t("roadmap.emailForm.tickResearch")}
      </Tick>
      <Tick checked={tickHear} onChange={setTickHear}>
        {t("roadmap.emailForm.tickHear")}
      </Tick>

      {result && !result.ok && (
        <p role="alert" className="text-sm font-semibold text-terra-dark">
          {t(`roadmap.emailForm.error.${result.error}`)}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !tickResearch || !tickHear}
        className="self-start rounded-full border-2 border-brown px-6 py-3 text-sm font-semibold text-brown disabled:opacity-50"
      >
        {pending ? t("roadmap.emailForm.sending") : `${t("roadmap.emailCta")} →`}
      </button>
    </form>
  );
}
