"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import { MAIN_BUTTON } from "@/components/v4/kit";
import type { QuiltPatch } from "@/lib/domain/quilt";
import type { ResultsEmailResult } from "@/lib/types/models";
import { emailMyResults } from "@/server/actions/results-email";

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-brown">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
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

function TiltedBlanket({ patches, width }: { patches: QuiltPatch[]; width: number }) {
  if (patches.length === 0) return null;
  return (
    <div className="-rotate-[4deg] rounded-[18px] bg-cream p-2.5 shadow-warm-lg" style={{ width: width + 20 }}>
      <Quilt patches={patches} answered={patches.length} className="!max-w-none" />
    </div>
  );
}

/**
 * TP20, "Email me my results" (boards D and M): a modal over "Two ways
 * forward" on a computer, a full screen on a phone. Both ticks are required
 * (C6). Her answers stay on this device until she sends this; the server
 * builds the PDF in `pdfLang`. Sent: on to "Your results are on their way".
 */
export default function EmailResultsForm({
  answers,
  patches,
  pdfLang,
  areas,
  onClose,
}: {
  answers: Record<number, unknown> | null;
  patches: QuiltPatch[];
  pdfLang: string;
  /** Her three areas, already joined into a phrase. */
  areas: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("common");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [tickResearch, setTickResearch] = useState(false);
  const [tickHear, setTickHear] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResultsEmailResult | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tickResearch || !tickHear) {
      setResult({ ok: false, error: "ticks" });
      return;
    }
    setPending(true);
    try {
      const res = await emailMyResults({ email, lang: pdfLang, tickResearch, tickHear, answers });
      setResult(res);
      if (res.ok) router.push("/roadmap/emailed");
    } catch {
      setResult({ ok: false, error: "failed" });
    } finally {
      setPending(false);
    }
  };

  /** "Download it here too": the same PDF as the email, from /api/results/pdf. */
  const download = async () => {
    setDownloading(true);
    setDownloadFailed(false);
    try {
      const res = await fetch("/api/results/pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, lang: pdfLang }),
      });
      if (!res.ok) throw new Error("not ok");
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "My-Mandi-results.pdf";
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setDownloadFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-cream lg:flex lg:items-center lg:justify-center lg:bg-brown/55 lg:p-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-results-title"
        className="flex min-h-[100dvh] flex-col lg:min-h-0 lg:w-[840px] lg:flex-row lg:overflow-hidden lg:rounded-[28px] lg:bg-white lg:shadow-warm-xl"
      >
        <div className="hidden w-[300px] flex-shrink-0 flex-col items-center justify-center gap-5 bg-mandi-split p-8 lg:flex">
          <TiltedBlanket patches={patches} width={170} />
          <p className="text-center text-sm font-bold text-brown">{t("roadmap.emailForm.file")}</p>
        </div>

        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-1 flex-col gap-4 px-5 py-6 lg:px-9 lg:py-8">
          <div className="flex items-start justify-between gap-4">
            <h2 id="email-results-title" className="font-display text-[26px] font-bold leading-tight text-brown lg:text-[28px]">
              {t("roadmap.emailCta")}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("roadmap.emailForm.close")}
              className="-mr-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-2xl leading-none text-brown hover:bg-cream-soft"
            >
              ×
            </button>
          </div>
          <p className="text-[15px] leading-relaxed text-brown-deep">{t("roadmap.emailBody", { areas })}</p>
          <div className="flex justify-center py-2 lg:hidden">
            <TiltedBlanket patches={patches} width={150} />
          </div>

          <div>
            <label htmlFor="results-email" className="block text-sm font-bold text-brown">
              {t("roadmap.emailForm.emailLabel")}
            </label>
            <input
              ref={field}
              id="results-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-describedby="results-email-hint"
              className="mt-1 w-full rounded-2xl border-2 border-cream-deep bg-white px-4 py-3 text-base text-brown focus:border-coral focus:outline-none"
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

          <div className="mt-auto flex flex-col items-center gap-4 pt-4 lg:mt-2 lg:flex-row lg:pt-0">
            <button type="submit" disabled={pending || !tickResearch || !tickHear} className={`${MAIN_BUTTON} w-full lg:w-auto`}>
              {pending ? t("roadmap.emailForm.sending") : t("roadmap.emailCta")}
            </button>
            <button
              type="button"
              onClick={() => void download()}
              disabled={downloading}
              className="text-sm font-bold text-terra-dark underline underline-offset-2 disabled:opacity-60"
            >
              {t("roadmap.download")}
            </button>
          </div>
          {downloadFailed && (
            <p role="alert" className="text-center text-sm font-semibold text-terra-dark lg:text-left">
              {t("roadmap.downloadError")}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
