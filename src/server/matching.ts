/**
 * Matching, the scheduled side (TP67). Server only; not a Server Action.
 * The admin side (the queue, Match) is in src/server/actions/matching.ts.
 */
import { MATCH_OVERDUE_HOURS } from "@/lib/domain/alerts";
import { queueMatchOverdue } from "@/server/alerts";
import { overdueMatches } from "@/server/data/matching";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";

/**
 * Queues "Match overdue (48 h)" for everyone still in Matching 48 hours after
 * paying. Keyed per woman, so each gets one alert however often this runs.
 * Counts only.
 */
export async function queueOverdueMatches(
  service: <T>(fn: (db: Db) => Promise<T>) => Promise<T> = withService,
): Promise<{ overdue: number; overdueQueued: number }> {
  return service(async (db) => {
    const overdue = await overdueMatches(db, MATCH_OVERDUE_HOURS);
    let overdueQueued = 0;
    for (const member of overdue) {
      if (await queueMatchOverdue(db, member)) overdueQueued++;
    }
    return { overdue: overdue.length, overdueQueued };
  });
}
