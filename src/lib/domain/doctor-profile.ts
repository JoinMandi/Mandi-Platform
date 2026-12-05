/**
 * The doctor profile fields the team edits on /admin/doctors (Stage 7a adds
 * the booking links, Teams and the appointment email). Pure, no I/O.
 *
 * Any booking system is fine (Calendly or the doctor's own), https only.
 */
import { isHttpsLink } from "./appointments";

export const BIO_MAX = 1200;

/** "live": going Live before she has submitted her onboarding (Stage 7c). */
export type DoctorFormIssue = "bookingUrl" | "bookingUrlQuick" | "email" | "bio" | "live";

const EMAIL = /^[^\s@<>(),;:"]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The problems with the new fields, empty when they can be saved. Empty fields are fine. */
export function doctorFormIssues(input: {
  booking_url: string | null;
  booking_url_quick: string | null;
  appointment_email: string | null;
  bio: string | null;
}): DoctorFormIssue[] {
  const issues: DoctorFormIssue[] = [];
  if (input.booking_url && !isHttpsLink(input.booking_url)) issues.push("bookingUrl");
  if (input.booking_url_quick && !isHttpsLink(input.booking_url_quick)) issues.push("bookingUrlQuick");
  if (input.appointment_email && !EMAIL.test(input.appointment_email)) issues.push("email");
  if (input.bio && input.bio.length > BIO_MAX) issues.push("bio");
  return issues;
}
