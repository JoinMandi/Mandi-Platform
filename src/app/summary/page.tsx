"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DoctorSummary from "@/components/results/DoctorSummary";
import { calculateScore } from "@/lib/domain/scoring";
import type { ScoreBand } from "@/lib/types/database";

interface StoredScore {
  menoScore: number;
  scoreBand: ScoreBand;
  selfHarmFlag?: boolean;
}

export default function SummaryPage() {
  const [answers, setAnswers] = useState<Record<number, unknown> | null>(null);
  const [previousAnswers, setPreviousAnswers] = useState<Record<number, unknown> | null>(null);
  const [stored, setStored] = useState<StoredScore | null>(null);
  const [lang, setLang] = useState("en");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setLang(new URLSearchParams(window.location.search).get("lang") ?? "en");
    try {
      const rawAnswers = localStorage.getItem("mandi-answers");
      if (rawAnswers) setAnswers(JSON.parse(rawAnswers) as Record<number, unknown>);
      const rawScore = localStorage.getItem("mandi-score");
      if (rawScore) setStored(JSON.parse(rawScore) as StoredScore);
      const rawPrevious = localStorage.getItem("mandi-previous-answers");
      if (rawPrevious) {
        setPreviousAnswers(JSON.parse(rawPrevious) as Record<number, unknown>);
      }
    } catch {
      /* leave the page in its empty state */
    }
  }, []);

  const score = useMemo(() => {
    if (stored) return stored;
    return answers ? calculateScore(answers) : null;
  }, [answers, stored]);

  const date = new Date().toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  if (!answers || !score) {
    return (
      <main className="min-h-screen bg-cream flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-display text-2xl text-brown mb-3">
            Your results are still on this device.
          </p>
          <Link href="/questionnaire" className="link-warm text-terra text-sm">
            Start the questionnaire →
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-white text-brown">
      <div className="mx-auto max-w-3xl px-8 py-10 print:px-0 print:py-0">
        <div className="mb-6 flex items-center justify-between print:hidden">
          <Link href="/roadmap" className="link-warm text-sm text-terra">
            ← Back to my results
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full bg-terra px-5 py-2.5 text-sm font-semibold text-cream"
          >
            Print / save as PDF
          </button>
        </div>

        <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
          Mandi · staging.joinmandi.co.za · joinmandi.com
        </p>
        <p className="mt-1 text-xs text-brown/50">
          PDF language: {lang.toUpperCase()} · {date}
        </p>

        <DoctorSummary
          answers={answers}
          previousAnswers={previousAnswers}
          score={score}
          date={date}
        />

        <p className="mt-10 text-xs text-brown/50">
          Mandi is not a diagnosis or a substitute for medical care. If you are in
          danger, call 112. SADAG: 0800 567 567.
        </p>
      </div>
    </main>
  );
}
