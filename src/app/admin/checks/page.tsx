"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import AlertTest from "@/components/admin/AlertTest";
import EmailTemplates from "@/components/admin/EmailTemplates";
import { fetchAdminChecks } from "@/server/actions/admin-checks";
import type { AdminChecks } from "@/lib/types/models";

const TIME = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : TIME.format(date);
}

type State = { kind: "loading" } | { kind: "error" } | { kind: "ok"; data: AdminChecks };

/** Read-only: the latest pilot rows, to see the v4 flow is writing them. */
export default function AdminChecksPage() {
  const { t } = useTranslation("common");
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchAdminChecks()
      .then((data) => !cancelled && setState({ kind: "ok", data }))
      .catch(() => !cancelled && setState({ kind: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const yes = t("admin.checks.yes");
  const no = t("admin.checks.no");
  const dash = "–";

  return (
    <div className="p-6 md:p-10">
      <h1 className="font-display text-3xl text-brown">{t("admin.checks.title")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-brown-soft">{t("admin.checks.intro")}</p>

      <div className="mt-8">
        <EmailTemplates />
      </div>

      <div className="mt-10">
        <AlertTest />
      </div>

      {state.kind === "loading" && (
        <p className="mt-6 text-sm text-brown-soft" role="status">
          {t("admin.checks.loading")}
        </p>
      )}
      {state.kind === "error" && (
        <p className="mt-6 text-sm font-semibold text-terra-dark" role="alert">
          {t("admin.checks.error")}
        </p>
      )}

      {state.kind === "ok" && (
        <div className="mt-8 flex flex-col gap-10">
          <CheckTable
            title={t("admin.checks.consents")}
            empty={t("admin.checks.empty")}
            head={[
              t("admin.checks.id"),
              t("admin.checks.code"),
              t("admin.checks.wording"),
              t("admin.checks.language"),
              t("admin.checks.hasVisitor"),
              t("admin.checks.hasUser"),
              t("admin.checks.channels"),
              t("admin.checks.time"),
            ]}
            rows={state.data.consents.map((r) => [
              r.id,
              r.code,
              r.wording_version,
              r.language ?? dash,
              r.has_visitor ? yes : no,
              r.has_user ? yes : no,
              r.channels?.length ? r.channels.join(", ") : dash,
              when(r.at),
            ])}
          />
          <CheckTable
            title={t("admin.checks.runs")}
            empty={t("admin.checks.empty")}
            head={[
              t("admin.checks.id"),
              t("admin.checks.source"),
              t("admin.checks.status"),
              t("admin.checks.hasVisitor"),
              t("admin.checks.time"),
            ]}
            rows={state.data.runs.map((r) => [
              r.id,
              r.source ?? dash,
              r.status,
              r.has_visitor ? yes : no,
              when(r.at),
            ])}
          />
          <CheckTable
            title={t("admin.checks.journey")}
            empty={t("admin.checks.empty")}
            head={[
              t("admin.checks.id"),
              t("admin.checks.step"),
              t("admin.checks.fromStep"),
              t("admin.checks.priceGroup"),
              t("admin.checks.reason"),
              t("admin.checks.time"),
            ]}
            rows={state.data.journey.map((r) => [
              r.id,
              r.step,
              r.from_step ?? dash,
              r.price_group,
              r.reason ?? dash,
              when(r.at),
            ])}
          />
          <CheckTable
            title={t("admin.checks.outbox")}
            empty={t("admin.checks.empty")}
            head={[t("admin.checks.template"), t("admin.checks.status"), t("admin.checks.time")]}
            rows={state.data.outbox.map((r) => [r.template, r.status, when(r.at)])}
          />
          <CheckTable
            title={t("admin.checks.jobRuns")}
            empty={t("admin.checks.empty")}
            head={[t("admin.checks.job"), t("admin.checks.result"), t("admin.checks.time")]}
            rows={state.data.jobRuns.map((r) => [r.job, r.result, when(r.at)])}
          />
          <CheckTable
            title={t("admin.checks.paymentInbox")}
            empty={t("admin.checks.empty")}
            head={[
              t("admin.checks.provider"),
              t("admin.checks.eventType"),
              t("admin.checks.processed"),
              t("admin.checks.time"),
            ]}
            rows={state.data.paymentInbox.map((r) => [r.provider, r.type, r.processed ? yes : no, when(r.at)])}
          />
        </div>
      )}
    </div>
  );
}

function CheckTable({
  title,
  empty,
  head,
  rows,
}: {
  title: string;
  empty: string;
  head: string[];
  rows: string[][];
}) {
  return (
    <section>
      <h2 className="font-display text-xl text-brown">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-brown-soft">{empty}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-3xl border border-cream-deep bg-cream-soft">
          <table className="w-full min-w-[560px] text-left text-sm text-brown">
            <thead>
              <tr className="border-b border-cream-deep">
                {head.map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-brown-soft">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-b border-cream-deep/60 last:border-0">
                  {row.map((cell, j) => (
                    <td key={j} className={`px-4 py-2.5 ${j === 0 ? "font-mono text-xs" : ""}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
