/**
 * Doctor-panel applications from the public Doctors page. Pure: validation,
 * the allowed origin, the rate-limit policy and the help message. The save
 * runs on the app (POST /api/doctor-applications), never on Netlify.
 */
import type { AttemptPolicy } from "@/lib/domain/attempt-limit";
import { DOCTOR_LANGUAGES } from "@/lib/domain/doctor-languages";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HPCSA_RE = /^MP\s?\d{7}$/i;
const LANGUAGES = new Set<string>(DOCTOR_LANGUAGES);

/** What the form sends. */
export interface DoctorApplication {
  name: string;
  hpcsa: string;
  email: string;
  phone: string;
  training: string;
  languages: string[];
  consent: boolean;
  contactConsent: boolean;
}

/** A checked, trimmed application, ready to store. */
export interface CleanDoctorApplication {
  name: string;
  hpcsa: string;
  email: string;
  phone: string;
  training: string;
  languages: string[];
  contactConsent: boolean;
}

export type DoctorApplicationCheck =
  | { ok: true; value: CleanDoctorApplication }
  | { ok: false; error: string };

/** The only sites that may post an application. */
export const DOCTOR_APPLICATION_ORIGINS: readonly string[] = [
  "https://joinmandi.com",
  "https://www.joinmandi.com",
];

/** True for an exact match only: scheme, host and no port. */
export function isAllowedOrigin(origin: string | null | undefined): origin is string {
  return typeof origin === "string" && DOCTOR_APPLICATION_ORIGINS.includes(origin);
}

/** Every POST from one IP address: 10 per 15 minutes. */
export const DOCTOR_APPLICATION_POLICY: AttemptPolicy = { max: 10, windowMs: 15 * 60_000 };

/** A real application is well under 2 KB; anything over this is refused. */
export const DOCTOR_APPLICATION_MAX_BYTES = 8 * 1024;

/**
 * Where she can email when a save fails, unless
 * NEXT_PUBLIC_DOCTOR_APPLICATIONS_EMAIL says otherwise. dev@, because hello@
 * has no mailbox yet.
 */
export const DEFAULT_HELP_ADDRESS = "dev@joinmandi.com";

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The help address if it is one plain address, otherwise dev@joinmandi.com. */
export function helpAddress(value: string | undefined | null): string {
  const v = value?.trim();
  return v && PLAIN_ADDRESS.test(v) ? v : DEFAULT_HELP_ADDRESS;
}

/** The help message up to the address (the form links the address). */
export const SAVE_FAILED_LEAD = "We couldn't save this just now. Please try again, or email us at";

/** What she sees when the application could not be saved, for any reason. */
export function saveFailedMessage(address: string): string {
  return `${SAVE_FAILED_LEAD} ${address}.`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * The checks the old applyDoctor action made, unchanged, over anything the body holds.
 * A missing or non-string field is treated as empty.
 */
export function validateDoctorApplication(raw: unknown): DoctorApplicationCheck {
  const args = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = text(args.name).trim();
  const hpcsa = text(args.hpcsa).trim().toUpperCase().replace(/\s+/g, " ");
  const email = text(args.email).trim().toLowerCase();
  const phone = text(args.phone).trim().slice(0, 24);
  const training = text(args.training).trim().slice(0, 500);
  const languages = Array.from(
    new Set(
      (Array.isArray(args.languages) ? args.languages : []).filter(
        (l): l is string => typeof l === "string" && LANGUAGES.has(l),
      ),
    ),
  );

  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!HPCSA_RE.test(hpcsa)) {
    return {
      ok: false,
      error: "Please enter your HPCSA number as MP followed by 7 digits.",
    };
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (phone.length < 9 || phone.length > 20) {
    return { ok: false, error: "Please enter a mobile number." };
  }
  if (!args.consent) {
    return { ok: false, error: "Please agree to the POPIA notice to apply." };
  }

  return {
    ok: true,
    value: {
      name,
      hpcsa,
      email,
      phone,
      training,
      languages,
      contactConsent: Boolean(args.contactConsent),
    },
  };
}
