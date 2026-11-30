"use server";

import type { AdminChecks } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import {
  latestConsents,
  latestJobRuns,
  latestJourneyEvents,
  latestOutbox,
  latestPaymentInbox,
  latestRuns,
} from "@/server/data/admin-checks";
import { withService } from "@/server/db/withUser";

/**
 * /admin/checks: the latest consent, run, journey, outbox, job-run and payment inbox rows, read-only. Admin
 * with a completed MFA challenge only. Read through the service role because
 * the research schema is closed to the app role.
 */
export async function fetchAdminChecks(): Promise<AdminChecks> {
  await requireAdminAal2();
  return withService(async (db) => ({
    consents: await latestConsents(db),
    runs: await latestRuns(db),
    journey: await latestJourneyEvents(db),
    outbox: await latestOutbox(db),
    jobRuns: await latestJobRuns(db),
    paymentInbox: await latestPaymentInbox(db),
  }));
}
