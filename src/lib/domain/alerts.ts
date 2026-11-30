/**
 * Team alerts for #pilot-alerts (Stage 6a). Pure. An alert names a pilot ID
 * and an event, nothing more: never an answer, a score, a name, an email or
 * any health detail.
 */

const PILOT_ID = /^P-\d{4}$/;

/** The proof-of-concept alert's pilot ID: a fixed test ID, not a real participant. */
export const POC_PILOT_ID = "P-0001";

/** True for a pilot ID such as P-0001. */
export function isPilotId(value: unknown): value is string {
  return typeof value === "string" && PILOT_ID.test(value);
}

/** "Payment received, P-0001". Refuses anything that is not a pilot ID. */
export function paymentReceivedText(pilotId: string): string {
  if (!isPilotId(pilotId)) throw new Error("not a pilot ID");
  return `Payment received, ${pilotId}`;
}

/** "New member to match with a doctor, P-0001". Refuses anything that is not a pilot ID. */
export function matchingNeededText(pilotId: string): string {
  if (!isPilotId(pilotId)) throw new Error("not a pilot ID");
  return `New member to match with a doctor, ${pilotId}`;
}
