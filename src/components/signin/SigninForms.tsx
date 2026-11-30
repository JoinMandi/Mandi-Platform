"use client";

import Link from "next/link";
import { useFormState, useFormStatus } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  chooseNewPassword,
  finishAppSetup,
  signInWithPassword,
  submitSigninCode,
  type SigninFormState,
} from "@/server/actions/signin";

/**
 * Native sign-in forms (Stage 5a). Every form posts to a server action, so
 * nothing she types goes into a URL. Presentation only: the actions decide.
 */

const FIELD =
  "w-full rounded-2xl border border-brown/20 bg-white px-4 py-3 text-base text-brown outline-none transition-colors focus:border-coral focus-visible:ring-2 focus-visible:ring-coral/40";
const LABEL = "block text-sm font-semibold text-brown mb-1.5";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const { t } = useTranslation("common");
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full inline-flex items-center justify-center rounded-full bg-terra px-6 py-3 font-semibold text-cream shadow-warm transition-colors hover:bg-terra-dark disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-terra focus-visible:ring-offset-2"
    >
      {pending ? t("auth.native.pending") : label}
    </button>
  );
}

function ErrorMessage({ state }: { state: SigninFormState }) {
  const { t } = useTranslation("common");
  if (!state.error) return null;
  return (
    <div role="alert" className="rounded-2xl bg-blush px-4 py-3 text-sm text-brown">
      <p>{t(`auth.native.error.${state.error}`)}</p>
      {state.error === "expired" && (
        // The action has already dropped the half-finished sign-in.
        <Link href="/signin" className="mt-2 inline-block link-warm text-terra">
          {t("auth.native.startAgain")}
        </Link>
      )}
    </div>
  );
}

function Heading({ title, body }: { title: string; body?: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-3xl text-brown mb-2">{title}</h1>
      {body && <p className="text-brown-soft text-sm leading-relaxed">{body}</p>}
    </div>
  );
}

export function PasswordForm({ next }: { next: string }) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(signInWithPassword, {});
  return (
    <>
      <Heading title={t("auth.native.title")} body={t("auth.native.subtitle")} />
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />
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
        </div>
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.submit")} />
      </form>
    </>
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
        className={`${FIELD} tracking-[0.3em] text-lg`}
      />
    </div>
  );
}

export function CodeForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(submitSigninCode, {});
  return (
    <>
      <Heading title={t("auth.native.codeTitle")} body={t("auth.native.codeBody")} />
      <form action={action} className="space-y-4">
        <CodeField />
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.codeSubmit")} />
      </form>
    </>
  );
}

export function AppSetupForm({
  qr,
  secretGrouped,
}: {
  qr: { size: number; path: string };
  secretGrouped: string;
}) {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(finishAppSetup, {});
  return (
    <>
      <Heading title={t("auth.native.setupTitle")} body={t("auth.native.setupBody")} />
      <div className="mb-6 flex flex-col items-center gap-3">
        <svg
          role="img"
          aria-label={t("auth.native.setupQrAlt")}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          width={220}
          height={220}
          shapeRendering="crispEdges"
          className="rounded-2xl"
        >
          <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
          <path d={qr.path} fill="#2C1810" />
        </svg>
        <p className="text-sm text-brown-soft text-center">{t("auth.native.setupKeyLabel")}</p>
        <code className="select-all break-words rounded-xl bg-white px-3 py-2 text-center font-mono text-sm text-brown">
          {secretGrouped}
        </code>
      </div>
      <p className="mb-4 text-sm text-brown-soft">{t("auth.native.setupCodeBody")}</p>
      <form action={action} className="space-y-4">
        <CodeField />
        <ErrorMessage state={state} />
        <Submit label={t("auth.native.codeSubmit")} />
      </form>
    </>
  );
}

export function NewPasswordForm() {
  const { t } = useTranslation("common");
  const [state, action] = useFormState(chooseNewPassword, {});
  return (
    <>
      <Heading
        title={t("auth.native.newPasswordTitle")}
        body={t("auth.native.newPasswordBody")}
      />
      <form action={action} className="space-y-4">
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
    </>
  );
}
