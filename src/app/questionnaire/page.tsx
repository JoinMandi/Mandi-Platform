"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  questions,
  type Question,
  type QuestionDomain,
} from "@/lib/domain/questions";
import { measurementInRange } from "@/lib/domain/answers";
import { calculateScore } from "@/lib/domain/scoring";
import { buildQuilt } from "@/lib/domain/quilt";
import { submitQuestionnaire } from "@/server/actions/questionnaire";
import { acceptV4Consent } from "@/server/actions/consent";
import { ensureConsentSynced } from "@/lib/pending-consent";
import {
  completeRun,
  loadRun,
  saveRunAnswer,
  startRun,
} from "@/server/actions/questionnaire-run";
import { logEngagement } from "@/server/actions/engagement";
import { loadProgress, saveProgress, clearProgress } from "@/lib/questionnaire-progress";
import { markFinished, markUnsynced, resetSync, syncAnswers } from "@/lib/answer-sync";
import QuestionScreen from "@/components/ui/QuestionScreen";
import ScaleInput from "@/components/ui/ScaleInput";
import DomainTransition from "@/components/ui/DomainTransition";
import TransitionScreen from "@/components/ui/TransitionScreen";
import BlanketReveal from "@/components/results/BlanketReveal";
import Quilt from "@/components/ui/Quilt";
import { MAIN_BUTTON } from "@/components/v4/kit";
import { OptionRow, TickRow } from "@/components/questionnaire/Options";
import { ResumeScreen, SafetyScreen, WelcomeScreen } from "@/components/questionnaire/IntroScreens";

const NA_SENTINEL = "__na__";

const SINGLE_SELECT = new Set<string>([
  "scale",
  "scale-optional",
  "multiple-choice",
  "select",
  "yes-no",
  "yes-no-notsure",
]);

type MeasurementAnswer = { value: number; unit: string };

function isMeasurement(v: unknown): v is MeasurementAnswer {
  return !!v && typeof v === "object" && "value" in v && "unit" in v;
}

function isAnsweredFor(q: Question, v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (q.type === "measurement") return isMeasurement(v) && v.value > 0 && measurementInRange(q.id, v);
  if (q.type === "multi-select") return Array.isArray(v) && v.length > 0;
  if (q.type === "scale-optional") return typeof v === "number" || v === NA_SENTINEL;
  if (q.type === "scale") return typeof v === "number";
  if (q.type === "number") return typeof v === "number" && v > 0;
  return true;
}

/**
 * Sends a C1 that was given offline before anything else syncs. Resolves
 * false while it is still pending; callers then keep answers on the device.
 */
function consentReady(): Promise<boolean> {
  return ensureConsentSynced(localStorage, acceptV4Consent);
}

async function startRunAfterConsent(): Promise<string | null> {
  return (await consentReady()) ? startRun() : null;
}

async function persistResponse(
  answers: Record<number, unknown>,
  responseId: string,
) {
  try {
    if (!(await consentReady())) return;
    const sessionId =
      typeof window !== "undefined" ? localStorage.getItem("mandi-session") : null;
    await submitQuestionnaire({
      answers: answers as Record<string, unknown>,
      responseId,
      sessionId,
    });
  } catch {
    /* best-effort — localStorage copy is the source of truth for the roadmap */
  }
}

type Phase = "loading" | "welcome" | "resume" | "question" | "safety" | "final";

/** Funnel analytics: fire-and-forget, no answers, no PII. */
function track(
  eventType: "questionnaire_start" | "questionnaire_domain" | "questionnaire_complete",
  targetId: string | null,
  meta?: Record<string, unknown>,
) {
  void logEngagement({
    eventType,
    targetId,
    sessionId: localStorage.getItem("mandi-session"),
    meta: { lang: localStorage.getItem("mandi-lang") ?? "en", ...meta },
  });
}

export default function QuestionnairePage() {
  const router = useRouter();
  const { t } = useTranslation("common");

  const [phase, setPhase] = useState<Phase>("loading");
  const [answers, setAnswers] = useState<Record<number, unknown>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [domainTransition, setDomainTransition] = useState<{
    completedDomain: QuestionDomain;
    nextDomain: QuestionDomain;
  } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [affirmation, setAffirmation] = useState<string | null>(null);
  const savedRef = useRef<ReturnType<typeof loadProgress>>(null);
  // Stable id for this attempt: a retry reuses it, so the server insert is
  // idempotent. (shortcut: parity table PK; move to questionnaire_runs in Phase 1)
  const responseIdRef = useRef<string | null>(null);
  // Cross-device resume token (opaque bearer secret, no PII).
  const resumeTokenRef = useRef<string | null>(null);
  const [resumeToken, setResumeToken] = useState<string | null>(null);
  const [saveCopied, setSaveCopied] = useState(false);

  const visibleQuestions = useMemo<Question[]>(
    () => questions.filter((q) => !q.skipCondition || !q.skipCondition(answers)),
    [answers],
  );
  const patches = useMemo(() => buildQuilt(visibleQuestions), [visibleQuestions]);
  const goldenId = useMemo(() => patches.find((p) => p.isGolden)?.questionId, [patches]);

  const total = visibleQuestions.length;
  const current = visibleQuestions[Math.min(currentIndex, total - 1)];
  const nextQuestion = visibleQuestions[currentIndex + 1];
  const answeredCount = visibleQuestions.filter((q) => isAnsweredFor(q, answers[q.id])).length;

  const goNextRef = useRef<() => void>(() => {});
  const advanceTimer = useRef<number | undefined>(undefined);

  // Answers the server hasn't stored yet go once she is online, C1 first.
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const syncRef = useRef<() => Promise<number>>(async () => 0);
  syncRef.current = () =>
    syncAnswers(
      localStorage,
      // Before she taps "Continue" on resume, her answers are only in saved progress.
      () => ({ ...(loadProgress()?.answers ?? {}), ...answersRef.current }) as Record<string, unknown>,
      {
      online: () => navigator.onLine,
      consentReady,
      runToken: ensureRun,
      saveAnswer: saveRunAnswer,
      completeRun,
      },
    );

  useEffect(() => {
    const sync = () => void syncRef.current();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, []);

  // ── Load saved progress on mount ─────────────────────────────
  useEffect(() => {
    if (!responseIdRef.current) responseIdRef.current = crypto.randomUUID();
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get("resume");
      const storedToken = localStorage.getItem("mandi-resume-token");
      const token = urlToken ?? storedToken;

      if (token) {
        const remote = await loadRun(token);
        if (remote && Object.keys(remote.answers).length > 0) {
          const remoteAnswers = remote.answers as Record<number, unknown>;
          resumeTokenRef.current = token;
          setResumeToken(token);
          localStorage.setItem("mandi-resume-token", token);
          setAnswers(remoteAnswers);
          const visible = questions.filter(
            (q) => !q.skipCondition || !q.skipCondition(remoteAnswers),
          );
          const firstUnanswered = visible.findIndex(
            (q) => !isAnsweredFor(q, remoteAnswers[q.id]),
          );
          setCurrentIndex(
            firstUnanswered < 0
              ? Math.max(0, visible.length - 1)
              : firstUnanswered,
          );
          setPhase("question");
          track("questionnaire_start", "/questionnaire");
          return;
        }
      }

      const saved = loadProgress();
      savedRef.current = saved;
      setPhase(saved ? "resume" : "welcome");
      if (saved) {
        void syncRef.current();
      } else {
        // A finished run's last answers get one more try, then a new run
        // starts clean.
        await syncRef.current().catch(() => 0);
        resetSync(localStorage);
        track("questionnaire_start", "/questionnaire");
        void startRunAfterConsent()
          .then((newToken) => {
            if (!newToken) return;
            resumeTokenRef.current = newToken;
            localStorage.setItem("mandi-resume-token", newToken);
            setResumeToken(newToken);
          })
          .catch(() => {});
      }
    })();
    // Runs once; the remote/local resume decision is made from storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Creates the server run lazily if the mount call failed or was cleared. */
  const ensureRun = async (): Promise<string | null> => {
    if (resumeTokenRef.current) return resumeTokenRef.current;
    const token = await startRunAfterConsent().catch(() => null);
    if (token) {
      resumeTokenRef.current = token;
      localStorage.setItem("mandi-resume-token", token);
      setResumeToken(token);
    }
    return token;
  };

  // ── Persist progress while answering ─────────────────────────
  useEffect(() => {
    if (phase === "question") saveProgress(answers, currentIndex);
  }, [answers, currentIndex, phase]);

  // ── Affirmation toast auto-dismiss ───────────────────────────
  useEffect(() => {
    if (!affirmation) return;
    const timer = window.setTimeout(() => setAffirmation(null), 3600);
    return () => window.clearTimeout(timer);
  }, [affirmation]);

  const goNext = () => {
    window.clearTimeout(advanceTimer.current);
    const q = visibleQuestions[currentIndex];
    if (!q || !isAnsweredFor(q, answers[q.id])) return;

    if (currentIndex >= total - 1) {
      const result = calculateScore(answers);
      if (typeof window !== "undefined") {
        const previous = localStorage.getItem("mandi-answers");
        if (previous) localStorage.setItem("mandi-previous-answers", previous);
        localStorage.setItem("mandi-score", JSON.stringify({ ...result, completedAt: new Date().toISOString() }));
        localStorage.setItem("mandi-answers", JSON.stringify(answers));
      }
      clearProgress();
      const finishedToken = resumeTokenRef.current;
      resumeTokenRef.current = null;
      setResumeToken(null);
      if (typeof window !== "undefined") {
        localStorage.removeItem("mandi-resume-token");
      }
      if (finishedToken) {
        // Completed once every answer is stored, now or when she is back online.
        markFinished(localStorage, finishedToken);
        void syncRef.current();
      }
      const responseId = responseIdRef.current ?? crypto.randomUUID();
      responseIdRef.current = responseId;
      void persistResponse(answers, responseId);
      track("questionnaire_complete", "/questionnaire", { score_band: result.scoreBand });
      setPhase(result.selfHarmFlag ? "safety" : "final");
      return;
    }

    if (nextQuestion && nextQuestion.domain !== q.domain) {
      track("questionnaire_domain", q.domain);
      setDomainTransition({ completedDomain: q.domain, nextDomain: nextQuestion.domain });
      return;
    }

    setCurrentIndex((i) => i + 1);
  };
  goNextRef.current = goNext;

  const goBack = () => {
    window.clearTimeout(advanceTimer.current);
    if (currentIndex === 0) return;
    setCurrentIndex((i) => i - 1);
  };

  const setAnswer = (value: unknown) => {
    const q = visibleQuestions[currentIndex];
    if (!q) return;
    const next = { ...answersRef.current, [q.id]: value };
    answersRef.current = next;
    setAnswers(next);
    markUnsynced(localStorage, String(q.id));
    void syncRef.current();
    if (q.id === goldenId) {
      const n = 1 + Math.floor(Math.random() * 4);
      setAffirmation(t(`questionnaire.affirmations.${n}`));
    }
    if (SINGLE_SELECT.has(q.type)) {
      window.clearTimeout(advanceTimer.current);
      advanceTimer.current = window.setTimeout(() => goNextRef.current(), 430);
    }
  };

  const onDomainTransitionDone = () => {
    setDomainTransition(null);
    setCurrentIndex((i) => i + 1);
  };

  const currentAnswer = current ? answers[current.id] : undefined;
  const isAnswered = current ? isAnsweredFor(current, currentAnswer) : false;

  // ── Render ───────────────────────────────────────────────────
  if (phase === "loading") return null;

  if (phase === "welcome") {
    return <WelcomeScreen onStart={() => setPhase("question")} />;
  }

  if (phase === "resume") {
    const saved = savedRef.current;
    const savedAnswers = (saved?.answers ?? {}) as Record<number, unknown>;
    const savedVisible = questions.filter((q) => !q.skipCondition || !q.skipCondition(savedAnswers));
    const savedAnswered = savedVisible.filter((q) => isAnsweredFor(q, savedAnswers[q.id])).length;
    return (
      <ResumeScreen
        questionNumber={Math.min((saved?.currentIndex ?? 0) + 1, savedVisible.length)}
        total={savedVisible.length}
        patches={buildQuilt(savedVisible)}
        answered={savedAnswered}
        onContinue={() => {
          if (saved) {
            setAnswers(saved.answers);
            setCurrentIndex(saved.currentIndex);
          }
          setPhase("question");
        }}
        onStartAgain={() => {
          clearProgress();
          resetSync(localStorage);
          responseIdRef.current = crypto.randomUUID();
          resumeTokenRef.current = null;
          setResumeToken(null);
          localStorage.removeItem("mandi-resume-token");
          setPhase("question");
          void startRunAfterConsent()
            .then((token) => {
              if (!token) return;
              resumeTokenRef.current = token;
              localStorage.setItem("mandi-resume-token", token);
              setResumeToken(token);
            })
            .catch(() => {});
        }}
      />
    );
  }

  if (phase === "safety") {
    return <SafetyScreen onCarryOn={() => setPhase("final")} />;
  }

  if (phase === "final") {
    const isCheckin =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("checkin");
    // A check-in keeps its own transition; the first time, her blanket is revealed (TP17).
    if (isCheckin) {
      return <TransitionScreen patches={patches} onDone={() => router.push("/check-in/then-and-now")} />;
    }
    return <BlanketReveal patches={buildQuilt(visibleQuestions, answers)} onDone={() => router.push("/roadmap")} />;
  }

  if (!current) return null;

  const isMulti = current.type === "multi-select";
  const saveControls = (
    <>
      {/* Visible way out: saving is automatic, so exiting is always safe. */}
      <button
        type="button"
        onClick={() => router.push("/")}
        className="min-h-[44px] text-sm font-semibold text-terra-dark underline underline-offset-2"
      >
        {t("questionnaire.saveExit")}
      </button>
      {/* Cross-device save: copy a bearer link she can open elsewhere. */}
      {resumeToken && (
        <button
          type="button"
          onClick={async () => {
            const link = `${window.location.origin}/questionnaire?resume=${resumeToken}`;
            try {
              await navigator.clipboard.writeText(link);
              setSaveCopied(true);
              window.setTimeout(() => setSaveCopied(false), 2500);
            } catch {
              /* clipboard unavailable — on-device resume still works */
            }
          }}
          className="min-h-[44px] text-sm font-semibold text-terra-dark underline underline-offset-2"
        >
          {saveCopied ? t("questionnaire.saveLinkCopied") : t("questionnaire.saveLink")}
        </button>
      )}
    </>
  );

  return (
    <>
      {domainTransition && (
        <DomainTransition
          key={`domain-${domainTransition.nextDomain}`}
          completedDomain={domainTransition.completedDomain}
          nextDomain={domainTransition.nextDomain}
          patches={patches}
          answeredCount={answeredCount}
          onDone={onDomainTransitionDone}
          onPause={() => router.push("/")}
        />
      )}

      <QuestionScreen
        current={currentIndex + 1}
        total={total}
        domain={current.domain}
        onBack={goBack}
        showBack={currentIndex > 0}
        patches={patches}
        answeredCount={answeredCount}
        onQuiltTap={() => setExpanded(true)}
        saveControls={saveControls}
      >
        <div key={current.id} className="flex flex-1 flex-col animate-rise-in">
          <h1
            className={`font-display text-[23px] font-bold leading-tight text-brown ${
              isMulti ? "lg:text-[28px]" : "lg:text-[32px]"
            }`}
          >
            {t(`questionnaire.${current.textKey}`)}
          </h1>
          {(current.hintKey || isMulti) && (
            <p className="mt-2 text-sm leading-relaxed text-brown-soft">
              {current.hintKey ? t(`questionnaire.${current.hintKey}`) : t("questionnaire.multiSelectHint")}
            </p>
          )}

          <div className="mt-6">{renderInput(current, currentAnswer, setAnswer, t)}</div>

          {/* Single choices move on by themselves; the rest get Next. */}
          {!SINGLE_SELECT.has(current.type) && (
            <div className="mt-auto pt-6 lg:mt-6 lg:pt-0">
              <button
                type="button"
                onClick={goNext}
                disabled={!isAnswered}
                className={`${MAIN_BUTTON} w-full lg:w-auto`}
              >
                {currentIndex < total - 1 ? t("questionnaire.next") : t("questionnaire.finish")}
              </button>
            </div>
          )}
        </div>
      </QuestionScreen>

      {/* Easter egg — expand the blanket */}
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-brown/70 backdrop-blur-sm px-6 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-4xl bg-cream-soft p-6 shadow-warm-xl animate-rise-in"
          >
            <p className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-terra">
              {t("questionnaire.quiltHeading")}
            </p>
            <h3 className="mt-1 text-center font-display text-xl text-brown">
              {t("questionnaire.patchesStitched", { done: answeredCount, total }).split("·")[0].trim()}
            </h3>
            <div className="mt-5">
              <Quilt patches={patches} answered={answeredCount} variant="full" className="mx-auto" />
            </div>
            <button
              onClick={() => setExpanded(false)}
              className="mx-auto mt-6 block rounded-full bg-terra px-9 py-2.5 text-sm font-semibold text-cream hover:bg-terra-dark transition-colors"
            >
              {t("questionnaire.quiltClose")}
            </button>
          </div>
        </div>
      )}

      {/* Easter egg — golden patch affirmation */}
      {affirmation && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-brown px-5 py-3 text-sm font-medium text-cream shadow-warm-xl animate-rise-in">
          <span className="text-golden">✦</span> {affirmation}
        </div>
      )}
    </>
  );
}

// ── INPUT RENDERERS ──────────────────────────────────────────

type TranslateFn = (key: string) => string;

function renderInput(
  q: Question,
  answer: unknown,
  setAnswer: (v: unknown) => void,
  t: TranslateFn,
) {
  switch (q.type) {
    case "scale":
      return (
        <ScaleInput
          value={typeof answer === "number" ? answer : null}
          onChange={setAnswer}
        />
      );
    case "scale-optional":
      return (
        <ScaleInput
          value={typeof answer === "number" ? answer : null}
          onChange={setAnswer}
          allowNotApplicable
          notApplicableSelected={answer === NA_SENTINEL}
          onNotApplicable={() => setAnswer(NA_SENTINEL)}
        />
      );
    case "multiple-choice":
      return <Choices q={q} answer={answer} setAnswer={setAnswer} t={t} />;
    case "select":
      return <Choices q={q} answer={answer} setAnswer={setAnswer} t={t} />;
    case "multi-select":
      return <MultiChoice q={q} answer={answer} setAnswer={setAnswer} t={t} />;
    case "yes-no":
      return <YesNo answer={answer} setAnswer={setAnswer} t={t} withNotSure={false} />;
    case "yes-no-notsure":
      return <YesNo answer={answer} setAnswer={setAnswer} t={t} withNotSure />;
    case "number":
      return (
        <div className="max-w-xs mx-auto w-full lg:mx-0">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            placeholder={t(`questionnaire.${q.textKey.split(".")[0]}.placeholder`)}
            value={typeof answer === "number" ? answer : ""}
            onChange={(e) => setAnswer(Number(e.target.value))}
            className="w-full text-center font-display text-3xl py-4 bg-cream-soft border-2 border-coral/30
              rounded-2xl text-brown focus:border-terra shadow-warm"
          />
        </div>
      );
    case "measurement":
      return <Measurement q={q} answer={answer} setAnswer={setAnswer} t={t} />;
    default:
      return null;
  }
}

function Choices({
  q,
  answer,
  setAnswer,
  t,
}: {
  q: Question;
  answer: unknown;
  setAnswer: (v: unknown) => void;
  t: TranslateFn;
}) {
  return (
    <div className="flex flex-col gap-3">
      {q.options?.map((opt) => (
        <OptionRow key={opt.value} selected={answer === opt.value} onClick={() => setAnswer(opt.value)}>
          {t(`questionnaire.${opt.labelKey}`)}
        </OptionRow>
      ))}
    </div>
  );
}

function MultiChoice({
  q,
  answer,
  setAnswer,
  t,
}: {
  q: Question;
  answer: unknown;
  setAnswer: (v: unknown) => void;
  t: TranslateFn;
}) {
  const selectedArr: string[] = Array.isArray(answer) ? (answer as string[]) : [];

  const toggle = (value: string) => {
    if (value === "none" || value === "not-sure") {
      setAnswer(selectedArr.includes(value) ? [] : [value]);
      return;
    }
    const withoutExclusives = selectedArr.filter((v) => v !== "none" && v !== "not-sure");
    if (withoutExclusives.includes(value)) {
      setAnswer(withoutExclusives.filter((v) => v !== value));
    } else {
      setAnswer([...withoutExclusives, value]);
    }
  };

  // Computer: a 2-column grid with 12 px gaps. Phone: one per row.
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {q.options?.map((opt) => (
        <TickRow key={opt.value} selected={selectedArr.includes(opt.value)} onClick={() => toggle(opt.value)}>
          {t(`questionnaire.${opt.labelKey}`)}
        </TickRow>
      ))}
    </div>
  );
}

function YesNo({
  answer,
  setAnswer,
  t,
  withNotSure,
}: {
  answer: unknown;
  setAnswer: (v: unknown) => void;
  t: TranslateFn;
  withNotSure: boolean;
}) {
  const opts = withNotSure
    ? [
        { v: "yes", label: t("questionnaire.yes") },
        { v: "no", label: t("questionnaire.no") },
        { v: "not-sure", label: t("questionnaire.notSure") },
      ]
    : [
        { v: "yes", label: t("questionnaire.yes") },
        { v: "no", label: t("questionnaire.no") },
      ];

  return (
    <div className="flex flex-col gap-3">
      {opts.map(({ v, label }) => (
        <OptionRow key={v} selected={answer === v} onClick={() => setAnswer(v)}>
          <span className="capitalize">{label}</span>
        </OptionRow>
      ))}
    </div>
  );
}

function Measurement({
  q,
  answer,
  setAnswer,
  t,
}: {
  q: Question;
  answer: unknown;
  setAnswer: (v: unknown) => void;
  t: TranslateFn;
}) {
  const meas = isMeasurement(answer) ? answer : { value: 0, unit: q.units?.[0]?.value ?? "" };
  const setValue = (n: number) => setAnswer({ ...meas, value: n });
  const setUnit = (u: string) => setAnswer({ ...meas, unit: u });
  // Shown once she leaves the field, so it doesn't flash while she types.
  const [touched, setTouched] = useState(false);
  const outOfRange = meas.value > 0 && !measurementInRange(q.id, meas);

  return (
    <div className="max-w-sm mx-auto w-full flex flex-col gap-3 lg:mx-0">
      <input
        type="number"
        inputMode="decimal"
        min={0}
        value={meas.value || ""}
        onChange={(e) => setValue(Number(e.target.value))}
        onBlur={() => setTouched(true)}
        aria-invalid={touched && outOfRange}
        aria-describedby={touched && outOfRange ? `q${q.id}-range` : undefined}
        className="w-full text-center font-display text-3xl py-4 bg-cream-soft border-2 border-coral/30
          rounded-2xl text-brown focus:border-terra shadow-warm"
      />
      <div className="flex gap-2 justify-center">
        {q.units?.map((u) => {
          const selected = meas.unit === u.value;
          return (
            <button
              key={u.value}
              type="button"
              onClick={() => setUnit(u.value)}
              className={`px-4 py-2 rounded-full text-xs font-semibold uppercase tracking-wider border
                ${selected
                  ? "bg-terra text-cream border-terra"
                  : "bg-transparent text-brown/60 border-brown/20 hover:border-terra"}`}
            >
              {t(u.labelKey)}
            </button>
          );
        })}
      </div>
      {touched && outOfRange && (
        <p id={`q${q.id}-range`} role="status" className="text-center text-sm text-terra-dark">
          {t(`questionnaire.q${q.id}.range`)}
        </p>
      )}
    </div>
  );
}
