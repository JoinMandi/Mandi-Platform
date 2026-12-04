"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import type { AdminDataRequest } from "@/lib/types/models";
import { markDataRequestAnswered } from "@/server/actions/data-requests";

const CLOSED = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function closedDay(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : CLOSED.format(date);
}

function Table({
  rows,
  open,
  onClose,
  busy,
}: {
  rows: AdminDataRequest[];
  open: boolean;
  onClose: (id: string) => void;
  busy: string | null;
}) {
  const { t } = useTranslation("common");
  if (rows.length === 0) {
    return <p className="text-sm text-brown/50">{t(open ? "admin.dataRequests.noneOpen" : "admin.dataRequests.noneClosed")}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-3xl bg-cream-soft shadow-warm">
      <table className="w-full text-left text-sm text-brown">
        <thead className="text-[11px] uppercase tracking-wider text-brown/60">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">{t("admin.dataRequests.received")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{t("admin.dataRequests.kindTitle")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{t("admin.dataRequests.answerBy")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{t("admin.dataRequests.email")}</th>
            <th scope="col" className="px-4 py-3 font-semibold">
              {open ? <span className="sr-only">{t("admin.dataRequests.markAnswered")}</span> : t("admin.dataRequests.closed")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-brown/10 align-top">
              <td className="px-4 py-3 whitespace-nowrap">{r.receivedOn}</td>
              <td className="px-4 py-3">{t(`admin.dataRequests.kind.${r.kind}`)}</td>
              <td className="px-4 py-3 whitespace-nowrap">{r.answerBy}</td>
              <td className="px-4 py-3">
                {r.email ? (
                  <a href={`mailto:${r.email}`} className="text-terra-dark underline underline-offset-2">{r.email}</a>
                ) : (
                  <span className="text-brown/50">{t("admin.dataRequests.noAccount")}</span>
                )}
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                {open ? (
                  <button
                    type="button"
                    onClick={() => onClose(r.id)}
                    disabled={busy !== null}
                    className="rounded-full bg-terra px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {busy === r.id ? t("admin.dataRequests.saving") : t("admin.dataRequests.markAnswered")}
                  </button>
                ) : (
                  r.closedAt && closedDay(r.closedAt)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Renders the requests it is given; "Mark answered" goes through the server action. */
export default function DataRequestsBoard({ requests }: { requests: AdminDataRequest[] }) {
  const { t } = useTranslation("common");
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();

  const close = async (id: string) => {
    setBusy(id);
    setFailed(false);
    try {
      const result = await markDataRequestAnswered(id);
      if (!result.ok && result.error !== "notOpen") setFailed(true);
      startTransition(() => router.refresh());
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  const open = requests.filter((r) => r.closedAt === null);
  const closed = requests.filter((r) => r.closedAt !== null);

  return (
    <>
      <header className="mb-8">
        <p className="text-[11px] uppercase tracking-[0.25em] text-terra font-semibold mb-2">POPIA</p>
        <h1 className="font-display text-4xl text-brown">{t("admin.dataRequests.title")}</h1>
        <p className="text-brown/65 mt-2">{t("admin.dataRequests.intro")}</p>
      </header>
      {failed && (
        <p role="alert" className="mb-4 text-sm font-semibold text-terra-dark">{t("admin.dataRequests.error")}</p>
      )}
      <h2 className="font-display text-2xl text-brown mb-3">{t("admin.dataRequests.open")}</h2>
      <Table rows={open} open onClose={(id) => void close(id)} busy={busy} />
      <h2 className="font-display text-2xl text-brown mt-12 mb-3">{t("admin.dataRequests.closedTitle")}</h2>
      <Table rows={closed} open={false} onClose={() => {}} busy={busy} />
    </>
  );
}
