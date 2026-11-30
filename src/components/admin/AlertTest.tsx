"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { sendAlertTest } from "@/server/actions/alerts-poc";

type State = "idle" | "sending" | "sent" | "off" | "failed";

/** Stage 6a: one test alert to #pilot-alerts through Make, behind MAKE_ALERTS_POC_ENABLED. */
export default function AlertTest() {
  const { t } = useTranslation("common");
  const [state, setState] = useState<State>("idle");
  const [reason, setReason] = useState("");

  async function send() {
    setState("sending");
    try {
      const res = await sendAlertTest();
      setReason(!res.ok && res.error === "failed" ? res.reason : "");
      setState(res.ok ? "sent" : res.error);
    } catch {
      setReason("request_failed");
      setState("failed");
    }
  }

  const message =
    state === "sent"
      ? t("admin.checks.alertSent")
      : state === "off"
        ? t("admin.checks.alertOff")
        : state === "failed"
          ? t("admin.checks.alertFailed", { reason })
          : null;

  return (
    <section>
      <h2 className="font-display text-xl text-brown">{t("admin.checks.alertTitle")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-brown-soft">{t("admin.checks.alertIntro")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button variant="secondary" size="sm" onClick={send} disabled={state === "sending" || state === "sent"}>
          {state === "sending" ? t("admin.checks.sesSending") : t("admin.checks.alertSend")}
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
