/**
 * Scheduled jobs, by the name in /api/cron/[job]. Each name matches an
 * EventBridge schedule in infra/jobs.tf (mandi-sweep → "sweep").
 * A job returns a small summary for web.job_runs: counts only, never an
 * address or any content.
 */
import { queueIntakeReminders } from "@/server/appointments";
import { queueDataRequestAlerts } from "@/server/data-requests";
import { dispatchEmails } from "@/server/email";
import { sweepPaymentInbox } from "@/server/payments";
import { dispatchPilotAlerts, queueOverdueAlerts } from "@/server/pilot-alerts";

export type JobDetail = Record<string, string | number | boolean>;

export interface Job {
  run(): Promise<JobDetail>;
}

export const JOBS: Record<string, Job> = {
  /**
   * Every 15 minutes: process any payment webhook the route didn't finish
   * (its alert email is queued then), queue the "data request open 25 days"
   * alert for any POPIA request still open (TP72, once each), queue the
   * 48-hour "Before your consultation" email for first appointments she
   * hasn't answered for (TP46, once each), then drain the email outbox. Then
   * queue "Match overdue (48 h)" for anyone waiting 48 hours (once each) and
   * post any pending #pilot-alerts.
   */
  sweep: {
    async run() {
      const inbox = await sweepPaymentInbox();
      const dataRequests = await queueDataRequestAlerts();
      const reminders = await queueIntakeReminders();
      const emails = await dispatchEmails();
      const overdue = await queueOverdueAlerts();
      return { ...inbox, ...dataRequests, ...reminders, ...emails, ...overdue, ...(await dispatchPilotAlerts()) };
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
