"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useTranslation } from "react-i18next";
import { BackToMyMandi } from "@/components/member/BackToMyMandi";
import { Actions, BackLink, CREAM_CARD, Lead, Logo, MAIN_BUTTON, Split } from "@/components/v4/kit";
import { JOINING_STEPS, whatsAppLink, type PaidReason } from "@/lib/domain/joining";
import {
  chooseWhatMatters,
  createAccount,
  saveFollowUp,
  shareSummary,
  type JoinFormState,
} from "@/server/actions/join";

/**
 * Stage 5 joining screens from Evelien's v4 board "5 · Paying and joining":
 * A/G create account (TP21), B/H what matters most (TP34), C/I follow-up
 * contact (TP35), D/J share my summary (TP30), E/K your next four months
 * (TP36). Presentation only: every form posts to a server action, so nothing
 * she types goes into a URL. Every tick starts unticked.
 */

const FIELD =
  "w-full rounded-[14px] border-2 border-cream-deep bg-white p-[14px] text-[15px] text-brown outline-none transition-colors placeholder:text-brown-muted focus:border-coral focus-visible:ring-2 focus-visible:ring-coral/40";
const LABEL = "mb-1.5 block text-sm font-bold text-brown";
/** Fills the phone column so the button sits at the bottom. */
const FORM = "flex flex-1 flex-col gap-4 lg:flex-none";

function useLang(): "en" | "af" {
  const { i18n } = useTranslation("common");
  return (i18n.language || "en").slice(0, 2) === "af" ? "af" : "en";
}

function StepCount({ step }: { step: number }) {
  const { t } = useTranslation("common");
  return <>{t("join.step", { n: step })}</>;
}

function Submit({ label, center = false }: { label: string; center?: boolean }) {
  const { pending } = useFormStatus();
  const { t } = useTranslation("common");
  const button = (
    <button type="submit" disabled={pending} className={MAIN_BUTTON}>
      {pending ? t("join.wait") : label}
    </button>
  );
  if (center) {
    return <div className="mt-auto flex flex-col pt-6 lg:mt-5 lg:items-center lg:pt-0 [&>*]:w-full lg:[&>*]:w-auto">{button}</div>;
  }
  return <Actions>{button}</Actions>;
}

function FormError({ message, children }: { message?: string; children?: React.ReactNode }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-[14px] bg-blush px-4 py-3 text-sm text-brown">
      <p>{message}</p>
      {children}
    </div>
  );
}

/** 24 px, radius 8 px; ticked: the gold-to-coral gradient with a dark tick. Starts unticked. */
function Tick({ name, children }: { name: string; children: React.ReactNode }) {
  const [checked, setChecked] = useState(false);
  return (
    <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-relaxed text-brown">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={(event) => setChecked(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-terra-dark peer-focus-visible:ring-offset-2 ${
          checked ? "bg-mandi-bar" : "border-2 border-cream-deep bg-white"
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

// ── A / G: create account (TP21) ──────────────────────────────────

/** Her finished runs on this device: the latest and the one before it. */
function readDeviceRuns(): string {
  const read = (key: string): unknown => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const score = read("mandi-score") as { completedAt?: string } | null;
  const runs = [
    { answers: read("mandi-answers"), completedAt: score?.completedAt ?? null },
    { answers: read("mandi-previous-answers"), completedAt: null },
  ].filter((run) => run.answers && typeof run.answers === "object");
  return JSON.stringify(runs);
}

export function AccountScreen({ email }: { email: string }) {
  const { t } = useTranslation("common");
  const lang = useLang();
  const [state, action] = useFormState<JoinFormState, FormData>(createAccount, {});
  const [runs, setRuns] = useState("[]");
  useEffect(() => setRuns(readDeviceRuns()), []);

  return (
    <Split
      eyebrow={<StepCount step={JOINING_STEPS.account} />}
      title={t("join.account.title")}
      phoneTitleSize="text-[27px]"
      line={
        <>
          <span className="hidden lg:inline">{t("join.account.lineComputer")}</span>
          <span className="lg:hidden">{t("join.account.linePhone")}</span>
        </>
      }
      rightClassName="lg:gap-4 lg:px-[100px] lg:py-11"
    >
      <form action={action} className={FORM} noValidate>
        <input type="hidden" name="runs" value={runs} />
        <input type="hidden" name="lang" value={lang} />
        <div>
          <label htmlFor="email" className={LABEL}>
            {t("join.account.email")}
          </label>
          <input id="email" name="email" type="email" autoComplete="username" defaultValue={email} required className={FIELD} />
        </div>
        <div>
          <label htmlFor="password" className={LABEL}>
            {t("join.account.password")}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            className={FIELD}
          />
        </div>
        <Tick name="c2">{t("join.account.tick")}</Tick>
        <FormError message={state.error ? t(`join.account.error.${state.error}`) : undefined}>
          {state.error === "exists" && (
            <Link
              href={`/signin?next=${encodeURIComponent("/join/what-matters")}`}
              className="mt-2 inline-block font-bold text-terra underline-offset-2 hover:underline"
            >
              {t("join.account.signIn")}
            </Link>
          )}
        </FormError>
        <Submit label={t("join.account.submit")} />
      </form>
    </Split>
  );
}

// ── B / H: what matters most (TP34) ───────────────────────────────

function OptionIcon({ reason }: { reason: PaidReason }) {
  const common = {
    width: 30,
    height: 30,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "flex-shrink-0 text-brown-warm",
  };
  if (reason === "doctor") {
    return (
      <svg {...common}>
        <path d="M6 3v5a4 4 0 0 0 8 0V3" />
        <path d="M10 12v3a5 5 0 0 0 10 0v-2" />
        <circle cx="20" cy="11" r="2" />
      </svg>
    );
  }
  if (reason === "diary") {
    return (
      <svg {...common}>
        <rect x="4" y="3" width="15" height="18" rx="2" />
        <path d="M8 3v18M11 8h5M11 12h5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" />
    </svg>
  );
}

const REASONS: { reason: PaidReason; key: "doctor" | "diary" | "learn" }[] = [
  { reason: "doctor", key: "doctor" },
  { reason: "diary", key: "diary" },
  { reason: "learn", key: "learn" },
];

export function WhatMattersScreen({ chosen: initial }: { chosen: PaidReason | null }) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState<JoinFormState, FormData>(chooseWhatMatters, {});
  const [chosen, setChosen] = useState<PaidReason | null>(initial);

  return (
    <main className="min-h-[100dvh] bg-cream lg:bg-mandi-matters">
      <form
        action={action}
        className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-5 py-5 sm:px-8 sm:py-8 lg:max-w-none lg:items-center lg:justify-center lg:gap-[14px] lg:px-[90px] lg:py-[50px] lg:text-center"
      >
        <div className="flex items-center justify-between gap-4 lg:hidden">
          <Logo />
          <p className="text-sm font-semibold text-brown">
            <StepCount step={JOINING_STEPS.whatMatters} />
          </p>
        </div>
        <p className="hidden text-sm font-semibold text-brown lg:block">
          <StepCount step={JOINING_STEPS.whatMatters} />
        </p>
        <h1 className="mt-8 font-display text-[27px] font-bold leading-[1.1] text-brown lg:mt-0 lg:text-[40px]">
          {t("join.whatMatters.title")}
        </h1>
        <p className="mt-2 text-sm text-brown-soft lg:mt-0 lg:text-base lg:text-brown">{t("join.whatMatters.line")}</p>

        <fieldset className="mt-6 flex w-full flex-col gap-3 lg:mt-[10px] lg:flex-row lg:gap-6">
          <legend className="sr-only">{t("join.whatMatters.title")}</legend>
          {REASONS.map(({ reason, key }) => {
            const on = chosen === reason;
            return (
              <label
                key={reason}
                className={`flex flex-1 cursor-pointer items-center gap-4 rounded-[18px] border-2 p-4 text-left has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-terra-dark lg:flex-col lg:items-start lg:gap-3 lg:p-6 ${
                  on ? "border-coral bg-mandi-chosen" : "border-cream-deep bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={reason}
                  checked={on}
                  onChange={() => setChosen(reason)}
                  className="sr-only"
                />
                <OptionIcon reason={reason} />
                <span className="flex flex-col gap-1">
                  <span className="text-base font-bold text-brown lg:text-xl">{t(`join.whatMatters.${key}Title`)}</span>
                  <span className="text-sm text-brown-soft lg:text-[15px]">{t(`join.whatMatters.${key}Line`)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className="mt-3 w-full lg:mt-0">
          <FormError message={state.error ? t("join.whatMatters.error") : undefined} />
        </div>
        <Submit label={t("join.whatMatters.submit")} center />
      </form>
    </main>
  );
}

// ── C / I: follow-up contact (TP35) ───────────────────────────────

/**
 * `fromMyMandi`: she opened it from Privacy in the member area to change how
 * we reach her, so the step counter gives way to the way back home.
 */
export function FollowUpScreen({ fromMyMandi = false }: { fromMyMandi?: boolean }) {
  const { t } = useTranslation("common");
  const lang = useLang();
  const [state, action] = useFormState<JoinFormState, FormData>(saveFollowUp, {});
  return (
    <Split
      eyebrow={
        fromMyMandi ? (
          <BackToMyMandi label={t("member.backToMyMandi")} />
        ) : (
          <StepCount step={JOINING_STEPS.followUp} />
        )
      }
      title={t("join.followUp.title")}
      phoneTitleSize="text-[27px]"
      rightClassName="lg:gap-4 lg:px-[90px] lg:py-11"
    >
      <form action={action} className={FORM} noValidate>
        <input type="hidden" name="lang" value={lang} />
        <p className="text-base leading-relaxed text-brown">{t("join.followUp.body")}</p>
        <Tick name="checkIns">{t("join.followUp.tickCheckIns")}</Tick>
        <div className="max-w-[360px]">
          <label htmlFor="phone" className={LABEL}>
            {t("join.followUp.phone")}
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={t("join.followUp.phonePlaceholder")}
            className={FIELD}
          />
        </div>
        <Tick name="whatsapp">{t("join.followUp.tickWhatsApp")}</Tick>
        <p className="text-sm text-brown-soft">{t("join.followUp.whatsappNote")}</p>
        <FormError message={state.error ? t(`join.followUp.error.${state.error}`) : undefined} />
        <Submit label={t("join.followUp.submit")} />
      </form>
    </Split>
  );
}

// ── D / J: share my summary (TP30, C3) ────────────────────────────

export function ShareScreen() {
  const { t } = useTranslation("common");
  const lang = useLang();
  const [state, action] = useFormState<JoinFormState, FormData>(shareSummary, {});
  const lines = ["what", "who", "change", "choice"] as const;
  return (
    <Split
      phoneTop={<BackLink href="/join/follow-up">{t("join.back")}</BackLink>}
      title={t("join.share.title")}
      line={t("join.share.line")}
      phoneTitleSize="text-[27px]"
    >
      <form action={action} className={FORM} noValidate>
        <input type="hidden" name="lang" value={lang} />
        <div className={`${CREAM_CARD} flex flex-col gap-3 p-5 text-[15px] leading-relaxed text-brown`}>
          {lines.map((key) => (
            <p key={key}>
              <Lead lead={t(`join.share.${key}Lead`)} rest={t(`join.share.${key}Rest`)} />
            </p>
          ))}
        </div>
        <Tick name="c3">{t("join.share.tick")}</Tick>
        <FormError message={state.error ? t(`join.share.error.${state.error}`) : undefined} />
        <Submit label={t("join.share.submit")} />
      </form>
    </Split>
  );
}

// ── E / K: your next four months (TP36) ───────────────────────────

/** The six steps, the same as the welcome email's four plus the questions and four months. */
export const NEXT_MONTHS_STEPS = [1, 2, 3, 4, 5, 6] as const;

export function NextMonthsScreen() {
  const { t } = useTranslation("common");
  return (
    <Split title={t("join.nextMonths.title")} phoneBand phoneTitleSize="text-[27px]" rightClassName="lg:gap-[18px] lg:px-16 lg:py-11">
      <ol className="flex flex-col gap-3 lg:gap-[18px]">
        {NEXT_MONTHS_STEPS.map((n) => (
          <li key={n} className="flex items-start gap-3 text-[13px] leading-relaxed text-brown lg:text-base">
            <span
              aria-hidden
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-mandi-bar text-sm font-bold text-brown"
            >
              {n}
            </span>
            <span className="pt-1 lg:pt-0.5">
              <Lead lead={t(`join.nextMonths.step${n}Lead`)} rest={t(`join.nextMonths.step${n}Rest`)} />
            </span>
          </li>
        ))}
      </ol>
      <Actions>
        <Link href="/my-journey" className={MAIN_BUTTON}>
          {t("join.nextMonths.submit")}
        </Link>
      </Actions>
    </Split>
  );
}

// ── Meet Hermi (TP37b) ────────────────────────────────────────────

/**
 * Not drawn on the board: it follows A's split. `whatsappNumber` comes from
 * the server setting; without it nothing about WhatsApp is shown.
 */
export function HermiScreen({ whatsappNumber }: { whatsappNumber: string | null }) {
  const { t } = useTranslation("common");
  const whatsappHref = whatsappNumber ? whatsAppLink(whatsappNumber, t("helpHermi.firstMessage")) : null;
  return (
    <Split title={t("helpHermi.title")} line={t("helpHermi.line")} phoneTitleSize="text-[27px]">
      <div className={`${CREAM_CARD} flex flex-col gap-2 p-5 text-[15px] leading-relaxed text-brown`}>
        <p className="font-bold">{t("helpHermi.name")}</p>
        {whatsappHref && <p>{t("helpHermi.body")}</p>}
        <p className="text-brown-soft">{t("helpHermi.notDoctor")}</p>
        {whatsappHref && <p className="text-brown-soft">{t("helpHermi.hours")}</p>}
      </div>
      <Actions>
        {whatsappHref && (
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={MAIN_BUTTON}>
            {t("helpHermi.submit")}
          </a>
        )}
        <Link href="/my-journey" className="text-center text-sm font-bold text-brown underline-offset-2 hover:underline">
          {t("helpHermi.later")}
        </Link>
      </Actions>
    </Split>
  );
}
