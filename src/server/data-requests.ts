/**
 * Ask for your data (TP72), the application side. Server only; not a Server
 * Action.
 *
 * Her request is logged the day it arrives (src/server/actions/member.ts).
 * POPIA gives us 30 days. The sweep (every 15 minutes) queues one alert email
 * to the information officer for each request still open 25 days after it
 * arrived, once: the alert names the day to answer by and nothing about her.
 */
import { answerBy, ALERT_AFTER_DAYS, informationOfficerAddress } from "@/lib/domain/member";
import { addDays, sastDay } from "@/lib/domain/member-dates";
import { markRequestAlerted, openRequestsToAlert } from "@/server/data/data-requests";
import { withService } from "@/server/db/withUser";
import { queueEmail } from "@/server/email";
import type { ServiceRunner } from "@/server/journey-events";
import { paymentAlertAddress } from "@/server/payments";

export interface DataRequestAlertDeps {
  service?: ServiceRunner;
  now?: Date;
  /** Defaults to INFORMATION_OFFICER_EMAIL, then the payment alert address. */
  to?: string;
}

/** Key per request: each is alerted once. */
export function dataRequestAlertKey(id: string): string {
  return `data-request-25:${id}`;
}

export async function queueDataRequestAlerts(deps: DataRequestAlertDeps = {}): Promise<{ dataRequestAlerts: number }> {
  const service = deps.service ?? withService;
  const today = sastDay(deps.now ?? new Date());
  const to = deps.to ?? informationOfficerAddress(process.env.INFORMATION_OFFICER_EMAIL) ?? paymentAlertAddress();
  return service(async (db) => {
    let dataRequestAlerts = 0;
    for (const request of await openRequestsToAlert(db, addDays(today, -ALERT_AFTER_DAYS))) {
      if (!(await markRequestAlerted(db, request.id))) continue;
      await queueEmail(db, {
        key: dataRequestAlertKey(request.id),
        template: "data-request-alert",
        lang: "en",
        to,
        params: { answerBy: answerBy(request.received_on) },
      });
      dataRequestAlerts++;
    }
    return { dataRequestAlerts };
  });
}
