/**
 * Scheduled jobs, by the name in /api/cron/[job]. Each name matches an
 * EventBridge schedule in infra/jobs.tf (mandi-sweep → "sweep").
 * A job returns a small summary for web.job_runs: counts only, never an
 * address or any content.
 */
import { dispatchAlerts } from "@/server/alerts";
import { dispatchEmails } from "@/server/email";
import { queueOverdueMatches } from "@/server/matching";
import { sweepPaymentInbox } from "@/server/payments";

export type JobDetail = Record<string, string | number | boolean>;

export interface Job {
  run(): Promise<JobDetail>;
}

export const JOBS: Record<string, Job> = {
  /**
   * Every 15 minutes: process any payment webhook the route didn't finish
   * (its alert email is queued then), then drain the email and #pilot-alerts
   * outboxes.
   */
  sweep: {
    async run() {
      const inbox = await sweepPaymentInbox();
      const emails = await dispatchEmails();
      return { ...inbox, ...emails, ...(await dispatchAlerts()) };
    },
  },
  /**
   * Hourly: anyone in Matching who paid more than 48 hours ago
   * (MATCH_OVERDUE_MINUTES) gets one "Match overdue (48 h)" alert (TP67),
   * then it is posted.
   */
  "match-overdue": {
    async run() {
      const overdue = await queueOverdueMatches();
      return { ...overdue, ...(await dispatchAlerts()) };
    },
  },
  /** 07:00 Africa/Johannesburg. Nothing to send yet; recorded so the schedule can be seen working. */
  "daily-digest": {
    async run() {
      return { skipped: "not built yet" };
    },
  },
};

export function findJob(name: string): Job | undefined {
  return Object.prototype.hasOwnProperty.call(JOBS, name) ? JOBS[name] : undefined;
}
