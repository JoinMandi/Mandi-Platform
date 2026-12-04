/** Data access — symptom_logs (the Phase 1 tracker; read only, for the doctor summary). New diary entries go to care.diary_entries (src/server/data/diary.ts). */
import type { Db } from "@/server/db/pool";
import { all } from "@/server/db/sql";
import type { SymptomLogRow } from "@/lib/types/database";

export async function recentLogsForUser(
  db: Db,
  userId: string,
  sinceDate: string,
): Promise<SymptomLogRow[]> {
  return all<SymptomLogRow>(
    db,
    `select * from care.symptom_logs
     where user_id = $1 and logged_date >= $2
     order by logged_date desc`,
    [userId, sinceDate],
  );
}
