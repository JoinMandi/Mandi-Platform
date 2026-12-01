/**
 * The weekly funnel and H1 (TP70, TP70b), the application side. Server only;
 * not a Server Action. Callers check the admin first.
 */
import { chooseWeek, h1Table, weeklyFunnel, type FunnelFacts } from "@/lib/domain/funnel";
import type { FunnelScreen } from "@/lib/types/models";
import { listResultsEmailTimes, listRunFacts, listWomanFacts } from "@/server/data/funnel";
import { withService } from "@/server/db/withUser";
import type { ServiceRunner } from "@/server/journey-events";

const date = (v: Date | string | null): Date | null => (v === null ? null : new Date(v));

export async function readFunnelFacts(service: ServiceRunner = withService): Promise<FunnelFacts> {
  return service(async (db) => {
    const [runs, resultsEmails, women] = [
      await listRunFacts(db),
      await listResultsEmailTimes(db),
      await listWomanFacts(db),
    ];
    return {
      runs: runs.map((r) => ({
        startedAt: new Date(r.started_at),
        submittedAt: date(r.submitted_at),
        source: r.source,
        firstSeenAt: date(r.first_seen_at),
        lang: r.lang,
      })),
      resultsEmails: resultsEmails.map((d) => new Date(d)),
      women: women.map((w) => ({
        group: w.price_group,
        paidReason: w.paid_reason,
        firstPaywallAt: date(w.first_paywall_at),
        firstPaidAt: date(w.first_paid_at),
        firstMatchedAt: date(w.first_matched_at),
        hasC3: w.has_c3,
      })),
    };
  });
}

/** The week asked for (?week=YYYY-MM-DD, a Monday), or this week. */
export async function funnelScreen(
  weekParam: unknown,
  deps: { service?: ServiceRunner; now?: Date } = {},
): Promise<FunnelScreen> {
  const now = deps.now ?? new Date();
  const facts = await readFunnelFacts(deps.service);
  return { funnel: weeklyFunnel(facts, chooseWeek(weekParam, now), now), h1: h1Table(facts.women, now) };
}
