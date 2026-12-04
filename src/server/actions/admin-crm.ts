"use server";

/** Application layer — per-user CRM timeline for the admin surface. */
import { requireAdmin } from "@/server/auth";
import { insertAuditLog } from "@/server/data/audit";
import { maskEmail } from "@/lib/domain/privacy";
import {
  checkinsForUser,
  latestResponsePerUser,
  recentEngagementForUser,
  recentLogsForUser,
  storiesForUser,
  userById,
} from "@/server/data/engagement";
import type {
  CheckinRow,
  QuestionnaireResponseRow,
  StoryRow,
  SymptomLogRow,
  UserRow,
} from "@/lib/types/database";
import type { EngagementEventType } from "@/server/data/engagement";
import { withService, withUser } from "@/server/db/withUser";

export interface UserTimeline {
  user: UserRow | null;
  latest: QuestionnaireResponseRow | null;
  checkins: CheckinRow[];
  logs: SymptomLogRow[];
  stories: StoryRow[];
  events: {
    id: number;
    created_at: string;
    event_type: EngagementEventType;
    target_id: string | null;
    meta: Record<string, unknown> | null;
  }[];
}

/** Powers `/admin/users/[id]`. Every view is audited. */
export async function fetchUserTimeline(userId: string): Promise<UserTimeline> {
  const actor = await requireAdmin();
  const isSuperadmin = actor.role === "superadmin";

  const data = await withUser({ id: actor.id, role: actor.role }, async (db) => {
    const user = await userById(db, userId);
    const latestMap = await latestResponsePerUser(db);
    const checkins = await checkinsForUser(db, userId);
    const logs = await recentLogsForUser(db, userId, 30);
    const stories = await storiesForUser(db, userId);
    const events = await recentEngagementForUser(db, userId, 20);
    return { user, latest: latestMap.get(userId) ?? null, checkins, logs, stories, events };
  });

  await withService((db) =>
    insertAuditLog(db, {
      action: "user_view",
      actorId: actor.id,
      actorEmail: actor.email,
      targetId: userId,
      meta: { isSuperadmin },
    }),
  );

  const safeUser =
    data.user && !isSuperadmin
      ? { ...data.user, email: maskEmail(data.user.email) }
      : data.user;

  return { ...data, user: safeUser };
}
