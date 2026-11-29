"use server";

import type { AdminChecks } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import { latestConsents, latestJourneyEvents, latestRuns } from "@/server/data/admin-checks";
import { withService } from "@/server/db/withUser";

/**
 * /admin/checks: the latest consent, run and journey rows, read-only. Admin
 * with a completed MFA challenge only. Read through the service role because
 * the research schema is closed to the app role.
 */
export async function fetchAdminChecks(): Promise<AdminChecks> {
  await requireAdminAal2();
  return withService(async (db) => ({
    consents: await latestConsents(db),
    runs: await latestRuns(db),
    journey: await latestJourneyEvents(db),
  }));
}
