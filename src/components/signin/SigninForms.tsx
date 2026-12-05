"use client";

import Link from "next/link";
import { useFormState, useFormStatus } from "react-dom";
import { useTranslation } from "react-i18next";
import { Actions, MAIN_BUTTON, Split, WHITE_CARD } from "@/components/v4/kit";
import {
  chooseNewPassword,
  finishAppSetup,
  requestPasswordReset,
  resetPassword,
  signInWithPassword,
  submitSigninCode,
  type SigninFormState,
} from "@/server/actions/signin";

/**
 * Native sign-in forms (Stage 5a). Every form posts to a server action, so
 * nothing she types goes into a URL. Presentation only: the actions decide.
 * Layout spec F: the A split (heading on the left, fields on the right),
 * one column on a phone with the button full width at the bottom.
 */

const FIELD =
  "w-full rounded-[14px] border-2 border-cream-deep bg-white p-[14px] text-[15px] text-brown outline-none transition-colors focus:border-coral focus-visible:ring-2 focus-visible:ring-coral/40";
const LABEL = "mb-1.5 block text-sm font-bold text-brown";
/** Right panel of the A split: 44 px 100 px on a computer. */
const RIGHT = "lg:gap-4 lg:px-[100px] lg:py-11";
/** Fills the phone column so the button sits at the bottom. */
const FORM = "flex flex-1 flex-col gap-4 lg:flex-none";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const { t } = useTranslation("common");
  return (
    <Actions>
      <button type="submit" disabled={pending} className={MAIN_BUTTON}>
        {pending ? t("auth.native.pending") : label}
      </button>
    </Actions>
  );
}

function ErrorMessage({ state }: { state: SigninFormState }) {
  const { t } = useTranslation("common");
  if (!state.error) return null;
  return (
    <div role="alert" className="rounded-[14px] bg-blush px-4 py-3 text-sm text-brown">
      <p>{t(`auth.native.error.${state.error}`)}</p>
      {state.error === "expired" && (
        // The action has already dropped the half-finished sign-in.
        <Link href="/signin" className="mt-2 inline-block font-bold text-terra underline-offset-2 hover:underline">
          {t("auth.native.startAgain")}
        </Link>
      )}
    </div>
  );
}

export function PasswordForm({ next, resetDone = false }: { next: string; resetDone?: boolean }) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(signInWithPassword, {});
  return (
    <Split title={t("auth.native.title")} line={t("auth.native.subtitle")} rightClassName={RIGHT}>
      <form action={action} className={FORM} noValidate>
        <input type="hidden" name="next" value={next} />
        {resetDone && !state.error && (
          <p role="status" className="rounded-[14px] bg-blush px-4 py-3 text-sm text-brown">
            {t("auth.native.forgotDone")}
          </p>
        )}
        <div>
          <label htmlFor="email" className={LABEL}>
            {t("auth.native.email")}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="password" className={LABEL}>
            {t("auth.native.password")}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={FIELD}
          />
          <Link
            href="/signin/forgot"
            className="mt-2 inline-block text-sm font-semibold text-terra underline-offset-2 hover:underline"
          >
            {t("auth.native.forgotLink")}
          </Link>
        </div>
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.submit")} />
      </form>
    </Split>
  );
}

function CodeField() {
  const { t } = useTranslation("common");
  return (
    <div>
      <label htmlFor="code" className={LABEL}>
        {t("auth.native.codeLabel")}
      </label>
      <input
        id="code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]*"
        maxLength={7}
        required
        className={`${FIELD} max-w-[240px] tracking-[0.3em] !text-lg`}
      />
    </div>
  );
}

export function CodeForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(submitSigninCode, {});
  return (
    <Split title={t("auth.native.codeTitle")} line={t("auth.native.codeBody")} rightClassName={RIGHT}>
      <form action={action} className={FORM}>
        <CodeField />
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.codeSubmit")} />
      </form>
    </Split>
  );
}

export function AppSetupForm({
  qr,
  secretGrouped,
  backTo = null,
}: {
  qr: { size: number; path: string };
  secretGrouped: string;
  /** A member who chose this in Me can go back; staff cannot skip it. */
  backTo?: string | null;
}) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(finishAppSetup, {});
  return (
    <Split
      title={t("auth.native.setupTitle")}
      line={t(backTo ? "auth.native.setupBodyChosen" : "auth.native.setupBody")}
      rightClassName={RIGHT}
    >
      <div className="flex flex-col items-center gap-3 lg:items-start">
        <div className={`${WHITE_CARD} p-4`}>
          <svg
            role="img"
            aria-label={t("auth.native.setupQrAlt")}
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            width={200}
            height={200}
            shapeRendering="crispEdges"
          >
            <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
            <path d={qr.path} fill="#2C1810" />
          </svg>
        </div>
        <p className="text-center text-sm text-brown-soft lg:text-left">{t("auth.native.setupKeyLabel")}</p>
        <code className="select-all break-words text-center font-mono text-sm font-bold text-brown lg:text-left">
          {secretGrouped}
        </code>
      </div>
      <form action={action} className={FORM}>
        <p className="text-[15px] text-brown">{t("auth.native.setupCodeBody")}</p>
        <CodeField />
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.codeSubmit")} />
        {backTo && (
          <Link href={backTo} className="text-center text-sm font-bold text-terra underline-offset-2 hover:underline">
            {t("auth.native.setupNotNow")}
          </Link>
        )}
      </form>
    </Split>
  );
}

export function NewPasswordForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(chooseNewPassword, {});
  return (
    <Split
      title={t("auth.native.newPasswordTitle")}
      line={t("auth.native.newPasswordBody")}
      rightClassName={RIGHT}
    >
      <form action={action} className={FORM}>
        <div>
          <label htmlFor="password" className={LABEL}>
            {t("auth.native.newPassword")}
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
        <div>
          <label htmlFor="confirm" className={LABEL}>
            {t("auth.native.confirmPassword")}
          </label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            className={FIELD}
          />
        </div>
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.newPasswordSubmit")} />
      </form>
    </Split>
  );
}

/**
 * Forgot password: the A split. Her email and "Send me a link"; Mandi emails
 * her a signed link in her language. Nothing says whether the account exists.
 */
export function ForgotPasswordForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(requestPasswordReset, {});
  return (
    <Split title={t("auth.native.forgotTitle")} rightClassName={RIGHT}>
      {state.sent ? (
        <p role="status" className="rounded-[14px] bg-blush px-4 py-3 text-[15px] text-brown">
          {t("auth.native.forgotSentBody")}
        </p>
      ) : (
        <form action={action} className={FORM} noValidate>
          <div>
            <label htmlFor="email" className={LABEL}>
              {t("auth.native.email")}
            </label>
            <input id="email" name="email" type="email" autoComplete="username" required className={FIELD} />
          </div>
          <ErrorMessage state={state} />
          <Submit label={t("auth.native.forgotSend")} />
        </form>
      )}
    </Split>
  );
}

/** From the emailed link: her new password. A link that's old or used says so, with a way to ask again. */
export function ResetPasswordForm({ token }: { token: string | null }) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(resetPassword, {});
  const dead = !token || state.error === "link";
  return (
    <Split title={t("auth.native.resetTitle")} line={t("auth.native.resetBody")} rightClassName={RIGHT}>
      {dead ? (
        <div role="alert" className="flex flex-col gap-4">
          <p className="rounded-[14px] bg-blush px-4 py-3 text-[15px] text-brown">{t("auth.native.error.link")}</p>
          <Actions>
            <Link href="/signin/forgot" className={MAIN_BUTTON}>
              {t("auth.native.forgotAgain")}
            </Link>
          </Actions>
        </div>
      ) : (
        <form action={action} className={FORM} noValidate>
          <input type="hidden" name="token" value={token} />
          <div>
            <label htmlFor="password" className={LABEL}>
              {t("auth.native.newPassword")}
            </label>https://github.com/JoinMandi/Mandi-Platform/pull/48/conflict?name=src%252Fcomponents%252Fsignin%252FSigninForms.tsx&ancestor_oid=8ba4a8c3e029258e480c5ba2d36cb9997671d91d&base_oid=5d1bc8c8267dacbf4854bc8ae245c4cdb003436e&head_oid=16cb41e0ce5f8a9fe49df8f34871c55147c340b1
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className={FIELD} />
          </div>
          <div>
            <label htmlFor="confirm" className={LABEL}>
              {t("auth.native.confirmPassword")}
            </label>
            <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required className={FIELD} />
          </div>
          <ErrorMessage state={state} />
          <Submit label={t("auth.native.forgotSave")} />
        </form>
      )}
    </Split>
  );
}
