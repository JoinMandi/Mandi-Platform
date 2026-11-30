"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/admin/FormPrimitives";
import { EMAIL_LANGUAGES, EMAIL_TEMPLATES, TEMPLATE_ROWS } from "@/lib/domain/email-templates";
import type { EmailPreview } from "@/lib/types/models";
import { sendSesTestEmail } from "@/server/actions/email-poc";
import { previewEmail } from "@/server/actions/email-preview";

type SendState = "idle" | "sending" | "sent" | "off" | "failed" | "invalid";
type PreviewState = { kind: "loading" } | { kind: "error" } | { kind: "ok"; data: EmailPreview };

const WIDTHS = [600, 390] as const;

/**
 * Stage 2c: every email template, rendered with sample fields at 600 and 390
 * px, plus its plain-text part. The test button sends the chosen one to dev@,
 * still behind SES_POC_ENABLED.
 */
export default function EmailTemplates() {
  const { t } = useTranslation("common");
  const [template, setTemplate] = useState<string>("welcome");
  const [lang, setLang] = useState<string>("en");
  const [preview, setPreview] = useState<PreviewState>({ kind: "loading" });
  const [send, setSend] = useState<SendState>("idle");
  const [reason, setReason] = useState("");
  const [recipient, setRecipient] = useState<"dev" | "extra">("dev");

  useEffect(() => {
    let cancelled = false;
    setPreview({ kind: "loading" });
    setSend("idle");
    previewEmail(template, lang)
      .then((data) => !cancelled && setPreview({ kind: "ok", data }))
      .catch(() => !cancelled && setPreview({ kind: "error" }));
    return () => {
      cancelled = true;
    };
  }, [template, lang]);

  async function sendTest() {
    setSend("sending");
    try {
      const res = await sendSesTestEmail(template, lang, recipient);
      setReason(!res.ok && res.error !== "off" ? res.reason : "");
      setSend(res.ok ? "sent" : res.error);
    } catch {
      setReason("RequestFailed");
      setSend("failed");
    }
  }

  const testTo = preview.kind === "ok" ? preview.data.testTo : null;
  const sentTo = testTo ? (recipient === "extra" && testTo.extra ? testTo.extra : testTo.dev) : "";
  const sendMessage =
    send === "sent"
      ? t("admin.checks.emailSentTo", { to: sentTo })
      : send === "off"
        ? t("admin.checks.sesOff")
        : send === "failed" || send === "invalid"
          ? t("admin.checks.sesFailed", { reason })
          : null;

  return (
    <section>
      <h2 className="font-display text-xl text-brown">{t("admin.checks.emailsTitle")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-brown-soft">{t("admin.checks.emailsIntro")}</p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brown-soft">
            {t("admin.checks.template")}
          </span>
          <select className={`${inputClass} min-w-[260px]`} value={template} onChange={(e) => setTemplate(e.target.value)}>
            {EMAIL_TEMPLATES.map((id) => (
              <option key={id} value={id}>
                {t(`admin.checks.emailTemplate.${id}`)} ({TEMPLATE_ROWS[id]})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brown-soft">
            {t("admin.checks.language")}
          </span>
          <select className={`${inputClass} min-w-[160px]`} value={lang} onChange={(e) => setLang(e.target.value)}>
            {EMAIL_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {t(`admin.checks.emailLang.${l}`)}
              </option>
            ))}
          </select>
        </label>
        {testTo?.extra && (
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brown-soft">
              {t("admin.checks.emailSendTo")}
            </span>
            <select
              className={`${inputClass} min-w-[220px]`}
              value={recipient}
              onChange={(e) => {
                setRecipient(e.target.value === "extra" ? "extra" : "dev");
                setSend("idle");
              }}
            >
              <option value="dev">{testTo.dev}</option>
              <option value="extra">{testTo.extra}</option>
            </select>
          </label>
        )}
        <Button variant="secondary" size="sm" onClick={sendTest} disabled={send === "sending" || send === "sent"}>
          {send === "sending" ? t("admin.checks.sesSending") : t("admin.checks.emailsSend")}
        </Button>
        {sendMessage && (
          <p
            className={`text-sm ${send === "sent" ? "text-brown" : "font-semibold text-terra-dark"}`}
            role={send === "sent" ? "status" : "alert"}
          >
            {sendMessage}
          </p>
        )}
      </div>

      {preview.kind === "loading" && (
        <p className="mt-4 text-sm text-brown-soft" role="status">
          {t("admin.checks.loading")}
        </p>
      )}
      {preview.kind === "error" && (
        <p className="mt-4 text-sm font-semibold text-terra-dark" role="alert">
          {t("admin.checks.emailsError")}
        </p>
      )}
      {preview.kind === "ok" && <PreviewPanel data={preview.data} />}
    </section>
  );
}

function PreviewPanel({ data }: { data: EmailPreview }) {
  const { t } = useTranslation("common");
  return (
    <div className="mt-5 flex flex-col gap-5">
      <dl className="grid max-w-3xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-brown">
        <dt className="font-semibold">{t("admin.checks.emailFrom")}</dt>
        <dd className="font-mono text-xs leading-5">{data.from}</dd>
        <dt className="font-semibold">{t("admin.checks.emailReplyTo")}</dt>
        <dd className="font-mono text-xs leading-5">{data.replyTo}</dd>
        <dt className="font-semibold">{t("admin.checks.emailSubject")}</dt>
        <dd>{data.subject}</dd>
        <dt className="font-semibold">{t("admin.checks.emailPreheader")}</dt>
        <dd>{data.preheader}</dd>
        <dt className="font-semibold">{t("admin.checks.emailStatus")}</dt>
        <dd>{t(`admin.checks.emailStatusValue.${data.status}`)}</dd>
      </dl>

      <div className="flex flex-wrap items-start gap-6">
        {WIDTHS.map((w) => (
          <figure key={w} className="flex flex-col gap-2">
            <figcaption className="text-xs font-semibold uppercase tracking-[0.18em] text-brown-soft">
              {w} px
            </figcaption>
            <EmailFrame html={data.html} width={w} title={`${data.subject} (${w} px)`} />
          </figure>
        ))}
      </div>

      <details className="max-w-3xl rounded-3xl border border-cream-deep bg-cream-soft p-4">
        <summary className="cursor-pointer text-sm font-semibold text-brown">{t("admin.checks.emailText")}</summary>
        <pre className="mt-3 whitespace-pre-wrap font-mono text-xs leading-5 text-brown">{data.text}</pre>
      </details>
    </div>
  );
}

/**
 * The email in a sandboxed frame: no scripts run in it. Same origin only so
 * the frame can grow to the email's height.
 */
function EmailFrame({ html, width, title }: { html: string; width: number; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(900);

  function fit() {
    const doc = ref.current?.contentDocument;
    if (doc?.documentElement) setHeight(doc.documentElement.scrollHeight + 4);
  }

  return (
    <iframe
      ref={ref}
      title={title}
      srcDoc={html}
      sandbox="allow-same-origin"
      onLoad={fit}
      style={{ width, height, border: "1px solid #F6E0CC", borderRadius: 12, background: "#FFFFFF" }}
    />
  );
}
