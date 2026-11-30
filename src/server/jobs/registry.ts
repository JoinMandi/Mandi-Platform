/**
 * Scheduled jobs, by the name in /api/cron/[job]. Each name matches an
 * EventBridge schedule in infra/jobs.tf (mandi-sweep → "sweep").
 * A job returns a small summary for web.job_runs: counts only, never an
 * address or any content.
 */
import { dispatchEmails } from "@/server/email";
import { sweepPaymentInbox } from "@/server/payments";

export type JobDetail = Record<string, string | number | boolean>;

export interface Job {
  run(): Promise<JobDetail>;
}

export const JOBS: Record<string, Job> = {
  /**
   * Every 15 minutes: process any payment webhook the route didn't finish
   * (its alert email is queued then), then drain the email outbox.
   */
  sweep: {
    async run() {
      const inbox = await sweepPaymentInbox();
      return { ...inbox, ...(await dispatchEmails()) };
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
