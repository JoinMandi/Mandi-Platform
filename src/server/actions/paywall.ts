"use server";

import { canDecline, isDeclineReason } from "@/lib/domain/paywall";
import { stepsBeforeCheckout } from "@/lib/domain/payment";
import { currentJourneyStep, recordJoined, recordJourneyStep } from "@/server/journey-events";
import { currentVisitor } from "@/server/visitor";

/**
 * She has the paywall in front of her (TP27): puts her journey at
 * `paywall_seen`. Takes nothing from the browser; the server reads her
 * visitor cookie and decides the move. A revisit writes nothing, and so does
 * a visitor who has paid. Never throws: the research record must not get in
 * her way.
 */
export async function markPaywallSeen(): Promise<void> {
  try {
    const visitor = await currentVisitor();
    if (!visitor) return;
    const steps = stepsBeforeCheckout(await currentJourneyStep(visitor.visitor_id));
    if (steps === "paid") return;
    for (const step of steps) {
      if (step === "joined") await recordJoined(visitor);
      else await recordJourneyStep(visitor, step);
    }
  } catch (error) {
    console.error(`paywall_seen not recorded: ${error instanceof Error ? error.name : "error"}`);
  }
}

/**
 * "Not now" (TP28): records `declined` with her reason, a fixed code, or none
 * when she skips. Only from the paywall or after a failed payment; anything
 * else writes nothing. Always lets her move on to /join/keep.
 */
export async function declinePaywall(reason: string | null): Promise<void> {
  try {
    const visitor = await currentVisitor();
    if (!visitor) return;
    if (!canDecline(await currentJourneyStep(visitor.visitor_id))) return;
    await recordJourneyStep(visitor, "declined", isDeclineReason(reason) ? { reason } : {});
  } catch (error) {
    console.error(`declined not recorded: ${error instanceof Error ? error.name : "error"}`);
  }
}
