"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { questions } from "@/lib/domain/questions";
import { buildQuilt, type QuiltPatch } from "@/lib/domain/quilt";
import { extremeSymptoms, hardestAreas, symptomName } from "@/lib/domain/results";
import type { Persona, ScoreBand } from "@/lib/domain/scoring";

export interface StoredScore {
  menoScore: number;
  scoreBand: ScoreBand;
  persona: Persona;
  selfHarmFlag: boolean;
  colleenFlag: boolean;
  /** When she finished (ISO); older results on the device don't have it. */
  completedAt?: string;
}

export interface ResultArea {
  domain: string;
  name: string;
  percent: number;
  extreme: { id: number; name: string }[];
}

/**
 * Her results, as they live on this device (mandi-score, mandi-answers).
 * Without them she goes back to the questionnaire. Presentation helper only:
 * the rules are the domain's.
 */
export function useStoredResults() {
  const router = useRouter();
  const { t, i18n } = useTranslation("common");
  const [score, setScore] = useState<StoredScore | null>(null);
  const [answers, setAnswers] = useState<Record<number, unknown> | null>(null);
  const [previous, setPrevious] = useState<Record<number, unknown> | null>(null);

  useEffect(() => {
    const read = <T,>(key: string): T | null => {
      try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    };
    const stored = read<StoredScore>("mandi-score");
    if (!stored) {
      router.replace("/questionnaire");
      return;
    }
    setScore(stored);
    setAnswers(read("mandi-answers"));
    setPrevious(read("mandi-previous-answers"));
  }, [router]);

  const patches: QuiltPatch[] = useMemo(() => {
    if (!answers) return [];
    const visible = questions.filter((q) => !q.skipCondition || !q.skipCondition(answers));
    return buildQuilt(visible, answers, previous);
  }, [answers, previous]);

  const areas: ResultArea[] = useMemo(
    () =>
      answers
        ? hardestAreas(answers).map((d) => ({
            domain: d.domain,
            name: t(`questionnaire.domain.${d.domain}.title`),
            percent: d.percent,
            extreme: extremeSymptoms(answers, d.domain).map((q) => ({
              id: q.id,
              name: symptomName(t(`questionnaire.${q.textKey}`)),
            })),
          }))
        : [],
    [answers, t],
  );

  const date = useMemo(() => {
    const at = score?.completedAt ? new Date(score.completedAt) : new Date();
    const locale = { af: "af-ZA", zu: "zu-ZA", xh: "xh-ZA" }[(i18n.language || "en").slice(0, 2)] ?? "en-ZA";
    try {
      return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(at);
    } catch {
      return at.toISOString().slice(0, 10);
    }
  }, [score, i18n.language]);

  /** "a, b and c" in her language. */
  const joinList = (items: string[]) =>
    items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${t("roadmap.results.and")} ${items[items.length - 1]}`;

  /** Inside a sentence, English and Afrikaans names start lower case. */
  const inSentence = (name: string) =>
    ["en", "af"].includes((i18n.language || "en").slice(0, 2)) ? name.charAt(0).toLowerCase() + name.slice(1) : name;

  return { score, answers, patches, areas, date, joinList, inSentence };
}
