"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DoctorApplicationListItem } from "@/lib/types/models";

const DATE = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE.format(date);
}

type State = { kind: "loading" } | { kind: "error" } | { kind: "ok"; rows: DoctorApplicationListItem[] };

/**
 * Read-only list of applications from the doctor application form, newest
 * first. Renders what `load` returns; no export and no editing.
 */
export default function DoctorApplications({ load }: { load: () => Promise<DoctorApplicationListItem[]> }) {
  const { t } = useTranslation("common");
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    load()
      .then((rows) => setState({ kind: "ok", rows }))
      .catch(() => setState({ kind: "error" }));
  }, [load]);

  return (
    <section className="mt-14" aria-labelledby="doctor-applications-title">
      <h2 id="doctor-applications-title" className="font-display text-2xl text-brown">
        {t("admin.doctorApplications.title")}
      </h2>
      <p className="text-brown/65 mt-1 mb-5 text-sm">{t("admin.doctorApplications.intro")}</p>

      {state.kind === "loading" ? (
        <p className="text-sm text-brown/50">{t("admin.doctorApplications.loading")}</p>
      ) : state.kind === "error" ? (
        <p role="alert" className="text-sm text-terra-dark">{t("admin.doctorApplications.error")}</p>
      ) : state.rows.length === 0 ? (
        <p className="text-sm text-brown/50">{t("admin.doctorApplications.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl bg-cream-soft shadow-warm">
          <table className="w-full text-left text-sm text-brown">
            <thead className="text-[11px] uppercase tracking-wider text-brown/60">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t("admin.doctorApplications.date")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("admin.doctorApplications.name")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("admin.doctorApplications.hpcsa")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("admin.doctorApplications.training")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("admin.doctorApplications.languages")}</th>
              </tr>
            </thead>
            <tbody>
              {state.rows.map((row) => (
                <tr key={row.id} className="border-t border-brown/10 align-top">
                  <td className="px-4 py-3 whitespace-nowrap">{when(row.created_at)}</td>
                  <td className="px-4 py-3">{row.name}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{row.hpcsa}</td>
                  <td className="px-4 py-3">{row.training}</td>
                  <td className="px-4 py-3">{row.languages.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
