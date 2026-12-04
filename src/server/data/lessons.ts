/** Data access — web.lesson_progress (TP26). Her own rows only (RLS); call with `withUser`. */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";

export async function doneLessons(db: Db, userId: string): Promise<string[]> {
  const rows = await all<{ lesson_id: string }>(
    db,
    `select lesson_id from web.lesson_progress where user_id = $1 order by done_at`,
    [userId],
  );
  return rows.map((r) => r.lesson_id);
}

/** Marks a lesson done once; a second time changes nothing. */
export async function markLessonDone(db: Db, userId: string, lessonId: string): Promise<void> {
  await run(
    db,
    `insert into web.lesson_progress (user_id, lesson_id) values ($1, $2)
     on conflict (user_id, lesson_id) do nothing`,
    [userId, lessonId],
  );
}
