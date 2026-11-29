"use server";

import { getSessionUser } from "@/server/auth";
import { insertResponse } from "@/server/data/questionnaire";
import { visitorHasConsent } from "@/server/data/consents";
import { withService, withUser } from "@/server/db/withUser";
import { readVisitorId } from "@/server/visitor";
import { calculateScore } from "@/lib/domain/scoring";

/**
 * Persists a completed questionnaire. Anonymous submissions are allowed, but
 * only from a visitor who has given C1: without it nothing is stored and
 * `stored` is false.
 *
 * The score is recomputed here from the raw answers — the client never
 * supplies the authoritative score. `responseId` is generated once per
 * attempt by the client, so a retry inserts the same row at most once.
 */
export async function submitQuestionnaire(args: {
  answers: Record<string, unknown>;
  responseId: string;
  sessionId?: string | null;
}): Promise<{ stored: boolean }> {
  const visitorId = await readVisitorId();
  const consented =
    visitorId !== null &&
    (await withService((db) => visitorHasConsent(db, visitorId, "C1")));
  if (!consented) return { stored: false };

  const numericAnswers = Object.fromEntries(
    Object.entries(args.answers).map(([key, value]) => [Number(key), value]),
  ) as Record<number, unknown>;
  const result = calculateScore(numericAnswers);

  const user = await getSessionUser();
  await withUser(user ? { id: user.id, role: user.role } : null, (db) =>
    insertResponse(db, {
      id: args.responseId,
      session_id: args.sessionId ?? null,
      user_id: user?.id ?? null,
      language_code: null,
      answers: args.answers,
      meno_score: result.menoScore,
      score_band: result.scoreBand,
      persona: result.persona,
      self_harm_flag: result.selfHarmFlag,
      colleen_flag: result.colleenFlag,
      top_domains: result.topDomains,
    }),
  );
  return { stored: true };
}
