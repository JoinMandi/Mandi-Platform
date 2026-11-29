"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { sendSesTestEmail } from "@/server/actions/email-poc";

type State = "idle" | "sending" | "sent" | "off" | "failed";

/** Stage 2a: one button that sends the SES test email to Busi. */
export default function SesTestEmail() {
  const { t } = useTranslation("common");
  const [state, setState] = useState<State>("idle");

  async function send() {
    setState("sending");
    try {
      const res = await sendSesTestEmail();
      setState(res.ok ? "sent" : res.error);
    } catch {
      setState("failed");
    }
  }

  const message =
    state === "sent"
      ? t("admin.checks.sesSent")
      : state === "off"
        ? t("admin.checks.sesOff")
        : state === "failed"
          ? t("admin.checks.sesFailed")
          : null;

  return (
    <section>
      <h2 className="font-display text-xl text-brown">{t("admin.checks.sesTitle")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-brown-soft">{t("admin.checks.sesIntro")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={send}
          disabled={state === "sending" || state === "sent"}
        >
          {state === "sending" ? t("admin.checks.sesSending") : t("admin.checks.sesSend")}
        </Button>
        {message && (
          <p
            className={`text-sm ${state === "sent" ? "text-brown" : "font-semibold text-terra-dark"}`}
            role={state === "sent" ? "status" : "alert"}
          >
            {message}
          </p>
        )}
      </div>
    </section>
  );
}
