"use server";

/**
 * Check-ins (six weeks, four months). The old consultation actions
 * (booking, recording consent, outcome) were retired in Stage 7a: her doctor
 * now lives under /my-journey/doctor and the doctor's outcome form at
 * /d/[token]/outcome.
 */
import { getSessionUser } from "@/server/auth";
import { withUser } from "@/server/db/withUser";
import { compareResponses, type CheckinComparison } from "@/lib/domain/checkin";
import { insertCheckin } from "@/server/data/checkins";
import { recentResponsesForUser } from "@/server/data/questionnaire";

export type { CheckinComparison };

const SIGNED_OUT = "Please sign in first.";

export async function submitCheckin(args: {
  type: "6week" | "4month";
  answers?: Record<string, number>;
  openResponse?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    const row = await withUser({ id: user.id, role: user.role }, (db) =>
      insertCheckin(db, {
        user_id: user.id,
        type: args.type,
        action_taken: args.answers ? JSON.stringify(args.answers) : null,
        open_response: args.openResponse ?? null,
      }),
    );
    return row ? { ok: true } : { ok: false, error: "Could not save. Please try again." };
  } catch {
    return { ok: false, error: "Could not save. Please try again." };
  }
}

export async function fetchCheckinComparison(): Promise<CheckinComparison | null> {
  const user = await getSessionUser();
  if (!user) return null;
  try {
    return await withUser({ id: user.id, role: user.role }, async (db) => {
      const rows = await recentResponsesForUser(db, user.id, 2);
      if (rows.length === 0) return null;
      const latest = rows[0];
      const previous = rows[1] ?? null;
      return compareResponses(previous, latest);
    });
  } catch {
    return null;
  }
}
