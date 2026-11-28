/**
 * Records a step on a visitor's journey. Server-only and deliberately not a
 * Server Action: steps are written by the server as things happen (consent,
 * payment webhooks, bookings), never on the browser's say-so.
 */
import { assertMove, type JourneyStep } from "@/lib/domain/journey";
import type { JourneyEventRow, VisitorRow } from "@/lib/types/database";
import {
  insertJourneyEvent,
  lastJourneyStep,
  lockVisitorJourney,
} from "@/server/data/journey-events";
import { withService } from "@/server/db/withUser";

/**
 * Appends `step` after her current step. Throws `JourneyMoveError` when the
 * move is not allowed, so a bad caller fails loudly instead of writing a
 * journey that could not have happened.
 */
export async function recordJourneyStep(
  visitor: Pick<VisitorRow, "visitor_id" | "price_group">,
  step: JourneyStep,
  meta: Record<string, unknown> = {},
): Promise<JourneyEventRow> {
  return withService(async (db) => {
    await lockVisitorJourney(db, visitor.visitor_id);
    const from = await lastJourneyStep(db, visitor.visitor_id);
    assertMove(from, step);
    return insertJourneyEvent(db, {
      visitor_id: visitor.visitor_id,
      from_step: from,
      step,
      price_group: visitor.price_group,
      meta,
    });
  });
}

/** `joined` is idempotent: a second consent from the same visitor is a no-op. */
export async function recordJoined(
  visitor: Pick<VisitorRow, "visitor_id" | "price_group">,
): Promise<void> {
  await withService(async (db) => {
    await lockVisitorJourney(db, visitor.visitor_id);
    const from = await lastJourneyStep(db, visitor.visitor_id);
    if (from !== null) return;
    assertMove(from, "joined");
    await insertJourneyEvent(db, {
      visitor_id: visitor.visitor_id,
      from_step: null,
      step: "joined",
      price_group: visitor.price_group,
    });
  });
}
