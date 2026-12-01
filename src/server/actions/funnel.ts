"use server";

import { GROUP_LABEL } from "@/lib/domain/alerts";
import {
  COMPLETED_TARGET_HIGH,
  REASON_ROWS,
  barShare,
  completedByLanguage,
  completedBySource,
  h1Table,
  matchedWithin48h,
  parseWeek,
  percent,
  shiftWeek,
  shortDate,
  shown,
  weekBounds,
  weekOf,
  weekShort,
  weekTitle,
  type CountRow,
} from "@/lib/domain/funnel";
import type { FunnelBar, FunnelView } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import {
  completedBefore,
  completedInWeek,
  downloadedCount,
  paidInWeek,
  paywallByGroup,
  paywallWomen,
  startedCount,
} from "@/server/data/funnel";
import { withService } from "@/server/db/withUser";

function bars(rows: CountRow[]): FunnelBar[] {
  const max = Math.max(0, ...rows.map((r) => r.n));
  return rows.map((r) => ({ label: r.label, value: shown(r.n), share: barShare(r.n, max) }));
}

/**
 * /admin/funnel (TP70, TP70b): one week's funnel and the H1 table, from
 * journey events, runs and consents. Admin with MFA only, read through the
 * service role. Every figure goes through the fewer-than-5 rule here, so the
 * page never receives a small count.
 */
export async function fetchFunnel(weekParam?: string, now: Date = new Date()): Promise<FunnelView> {
  await requireAdminAal2();
  const week = parseWeek(weekParam, now);
  const { start, end } = weekBounds(week);

  const data = await withService(async (db) => ({
    started: await startedCount(db, start, end),
    completed: await completedInWeek(db, start, end),
    completedSoFar: await completedBefore(db, end.getTime() < now.getTime() ? end : now),
    downloaded: await downloadedCount(db, start, end),
    paywall: await paywallByGroup(db, start, end),
    paid: await paidInWeek(db, start, end),
    paywallWomen: await paywallWomen(db),
  }));

  const completed = data.completed.map((c) => ({
    source: c.source,
    arrivedAt: new Date(c.arrived_at),
    language: c.language_code,
  }));
  const sawA = data.paywall.find((p) => p.price_group === "A")?.n ?? 0;
  const sawB = data.paywall.find((p) => p.price_group === "B")?.n ?? 0;
  const matched = matchedWithin48h(
    data.paid
      .filter((p) => p.doctor_path)
      .map((p) => ({ paidAt: new Date(p.paid_at), matchedAt: p.matched_at ? new Date(p.matched_at) : null })),
    now,
  );

  const h1 = h1Table(
    data.paywallWomen.map((w) => ({
      group: w.price_group,
      firstSeen: new Date(w.first_seen),
      firstPaid: w.first_paid ? new Date(w.first_paid) : null,
    })),
    now,
  );
  const closedWeeks = h1.weeks.filter((w) => w.closed).length;

  const thisWeek = weekOf(now);
  const next = shiftWeek(week, 1);

  return {
    week,
    title: weekTitle(week),
    previousWeek: shiftWeek(week, -1),
    nextWeek: next <= thisWeek ? next : null,
    progress: {
      value: shown(data.completedSoFar),
      share: data.completedSoFar < 5 ? 0 : Math.min(1, data.completedSoFar / COMPLETED_TARGET_HIGH),
    },
    kpis: [
      { label: "Started", value: shown(data.started) },
      { label: "Completed", value: shown(completed.length) },
      { label: "Downloaded (email)", value: shown(data.downloaded) },
      { label: "Saw paywall", value: shown(sawA + sawB) },
      { label: "Paid", value: shown(data.paid.length) },
      { label: "Matched in 48h", value: percent(matched.within, matched.base) },
    ],
    bySource: bars(completedBySource(completed)),
    byLanguage: bars(completedByLanguage(completed)),
    paywallByGroup: bars([
      { label: "R99", n: sawA },
      { label: "R149", n: sawB },
    ]),
    mattered: REASON_ROWS.map(([reason, label]) => ({
      label,
      r99: shown(data.paid.filter((p) => p.price_group === "A" && p.paid_reason === reason).length),
      r149: shown(data.paid.filter((p) => p.price_group === "B" && p.paid_reason === reason).length),
    })),
    h1: {
      rows: h1.weeks.flatMap((w) =>
        (["A", "B"] as const).map((g) => ({
          week: weekShort(w.week),
          group: GROUP_LABEL[g],
          saw: shown(w.groups[g].saw),
          paid: shown(w.groups[g].paid),
          h1: percent(w.groups[g].paid, w.groups[g].saw, 1),
          closed: w.closed,
          window: w.closed ? `Closed ${shortDate(w.closesOn)}` : `Open until ${shortDate(w.closesOn)}`,
        })),
      ),
      total:
        closedWeeks === 0
          ? null
          : {
              saw: `${shown(h1.closedTotal.A.saw)} · ${shown(h1.closedTotal.B.saw)}`,
              paid: `${shown(h1.closedTotal.A.paid)} · ${shown(h1.closedTotal.B.paid)}`,
              h1: `${percent(h1.closedTotal.A.paid, h1.closedTotal.A.saw, 1)} · ${percent(h1.closedTotal.B.paid, h1.closedTotal.B.saw, 1)}`,
            },
    },
  };
}
