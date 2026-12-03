/**
 * Saving doctor-panel applications on the app. Server only.
 *
 * The lead goes to web.exhibition_signups as before. If the save fails, the
 * log line holds the error's name or Postgres code only, never her details,
 * and Busi gets a short alert email with no personal data. The alert goes
 * straight to the mailer, not through the outbox: the outbox is in the same
 * database that may have just failed.
 */
import {
  DOCTOR_APPLICATION_POLICY,
  type CleanDoctorApplication,
} from "@/lib/domain/doctor-application";
import { renderEmail } from "@/lib/domain/email-templates";
import { insertExhibitionSignup } from "@/server/data/exhibition-signups";
import { withAnon } from "@/server/db/withUser";
import { createIpLimiter } from "@/server/ip-limit";
import { emailContext } from "@/server/email";
import { isPlainAddress, replyToAddress, type Mailer } from "@/server/integrations/mailer";
import { getMailer } from "@/server/integrations/ses-mailer";

/** POST /api/doctor-applications, per IP address. */
export const doctorApplicationLimiter = createIpLimiter(DOCTOR_APPLICATION_POLICY);

/** Where the alert goes when DOCTOR_APPLICATION_ALERT_TO is unset. */
export const DEFAULT_DOCTOR_ALERT_TO = "dev@joinmandi.com";

/** DOCTOR_APPLICATION_ALERT_TO if it is one plain address, otherwise dev@joinmandi.com. */
export function doctorAlertAddress(
  value: string | undefined = process.env.DOCTOR_APPLICATION_ALERT_TO,
): string {
  const v = value?.trim();
  return v && isPlainAddress(v) ? v : DEFAULT_DOCTOR_ALERT_TO;
}

/** At most one alert per this long, so an outage doesn't flood her inbox. */
export const ALERT_COOLDOWN_MS = 15 * 60_000;

const SQLSTATE = /^[0-9A-Z]{5}$/;

/** A Postgres error's SQLSTATE, or the error's name. Never the message. */
export function errorCode(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const e = error as Error & Record<string, unknown>;
  if (typeof e.severity === "string" && typeof e.code === "string" && SQLSTATE.test(e.code)) {
    return e.code;
  }
  return error.name || "UnknownError";
}

export interface SaveDeps {
  insert?: (app: CleanDoctorApplication) => Promise<boolean>;
  mailer?: Mailer;
  now?: number;
}

function insertLead(app: CleanDoctorApplication): Promise<boolean> {
  return withAnon((db) =>
    insertExhibitionSignup(db, {
      email: app.email,
      whatsapp: app.phone || null,
      age_band: null,
      language_code: null,
      meno_score: null,
      score_band: null,
      answers: {
        kind: "doctor-application",
        name: app.name,
        hpcsa: app.hpcsa,
        training: app.training,
        languages: app.languages,
        contactConsent: app.contactConsent,
      },
      consent: true,
      marketing_opt_in: app.contactConsent,
      source: "doctor-application",
    }),
  );
}

let lastAlertAt: number | null = null;

/** Tests only. */
export function resetAlertCooldown() {
  lastAlertAt = null;
}

/** "A doctor application failed", to Busi. No fields: nothing about the doctor. */
async function alertBusi(mailer: Mailer, now: number): Promise<void> {
  if (lastAlertAt !== null && now - lastAlertAt < ALERT_COOLDOWN_MS) return;
  lastAlertAt = now;
  try {
    const email = renderEmail("doctor-application-failed-alert", "en", {}, emailContext());
    const sent = await mailer.send({
      to: doctorAlertAddress(),
      fromName: email.fromName,
      replyTo: replyToAddress(),
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    if (!sent.ok) console.error(`[doctor-application] alert not sent: ${sent.code}`);
  } catch (error) {
    console.error(`[doctor-application] alert not sent: ${errorCode(error)}`);
  }
}

/** True once the lead is stored. Never throws. */
export async function saveDoctorApplication(
  app: CleanDoctorApplication,
  deps: SaveDeps = {},
): Promise<boolean> {
  let code: string;
  try {
    if (await (deps.insert ?? insertLead)(app)) return true;
    code = "NotInserted";
  } catch (error) {
    code = errorCode(error);
  }
  console.error(`[doctor-application] not saved: ${code}`);
  await alertBusi(deps.mailer ?? getMailer(), deps.now ?? Date.now());
  return false;
}
