/**
 * Records a step on a visitor's journey. Server-only and deliberately not a
 * Server Action: steps are written by the server as things happen (consent,
 * payment webhooks, bookings), never on the browser's say-so.
 */
import { resolveMove, type JourneyStep } from "@/lib/domain/journey";
import type { JourneyEventRow, VisitorRow } from "@/lib/types/database";
import {
  insertJourneyEvent,
  lastJourneyEvent,
  lockVisitorJourney,
} from "@/server/data/journey-events";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";

/** Runs `fn` in a service-role transaction. Injected by tests. */
export type ServiceRunner = <T>(fn: (db: Db) => Promise<T>) => Promise<T>;

export type JourneyRecord = {
  /** False when she was already at this step: the first event is kept. */
  recorded: boolean;
  event: JourneyEventRow;
};

/**
 * Appends `step` after her current step. Repeating her current step (a
 * paywall revisit, a webhook retry) is a no-op that returns the first event.
 * Throws `JourneyMoveError` for a move that is not allowed, so a bad caller
 * fails loudly instead of writing a journey that could not have happened.
 */
export async function recordJourneyStep(
  visitor: Pick<VisitorRow, "visitor_id" | "price_group">,
  step: JourneyStep,
  meta: Record<string, unknown> = {},
  service: ServiceRunner = withService,
): Promise<JourneyRecord> {
  return service((db) => appendJourneyStep(db, visitor, step, meta));
}

/**
 * `recordJourneyStep` inside a service transaction the caller already holds,
 * so the step commits together with what it causes (matching writes
 * `matched` and queues "Meet your doctor" in one transaction). Same rules.
 */
export async function appendJourneyStep(
  db: Db,
  visitor: Pick<VisitorRow, "visitor_id" | "price_group">,
  step: JourneyStep,
  meta: Record<string, unknown> = {},
): Promise<JourneyRecord> {
  await lockVisitorJourney(db, visitor.visitor_id);
  const last = await lastJourneyEvent(db, visitor.visitor_id);
  const from = last?.step ?? null;
  if (resolveMove(from, step) === "noop" && last) {
    return { recorded: false, event: last };
  }
  const event = await insertJourneyEvent(db, {
    visitor_id: visitor.visitor_id,
    from_step: from,
    step,
    price_group: visitor.price_group,
    meta,
  });
  return { recorded: true, event };
}

/**
 * Starts her journey at `joined`. A later consent from the same visitor, at
 * whatever step she has reached, writes nothing.
 */
export async function recordJoined(
  visitor: Pick<VisitorRow, "visitor_id" | "price_group">,
  service: ServiceRunner = withService,
): Promise<void> {
  await service(async (db) => {
    await lockVisitorJourney(db, visitor.visitor_id);
    if (await lastJourneyEvent(db, visitor.visitor_id)) return;
    await insertJourneyEvent(db, {
      visitor_id: visitor.visitor_id,
      from_step: null,
      step: "joined",
      price_group: visitor.price_group,
    });
  });
}

/** Her current journey step, or null before she has joined. Read only. */
export async function currentJourneyStep(
  visitorId: string,
  service: ServiceRunner = withService,
): Promise<JourneyStep | null> {
  const last = await service((db) => lastJourneyEvent(db, visitorId));
  return last?.step ?? null;
}
