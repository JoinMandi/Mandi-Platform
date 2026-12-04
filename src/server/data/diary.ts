/** Data access — care.diary_entries (TP25). Her own rows only (RLS); call with `withUser`. */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { DiaryEntryRow } from "@/lib/types/database";

/**
 * Saves one day: one row per item. Saving again the same day updates that
 * day's rows (the unique key is user, day and item).
 */
export async function saveDiaryDay(
  db: Db,
  userId: string,
  day: string,
  entries: readonly { item: string; value: number }[],
): Promise<void> {
  if (entries.length === 0) return;
  const values: unknown[] = [userId, day];
  const tuples = entries.map((e, i) => {
    values.push(e.item, e.value);
    return `($1, $2::date, $${3 + i * 2}, $${4 + i * 2})`;
  });
  await run(
    db,
    `insert into care.diary_entries (user_id, entry_date, item, value)
     values ${tuples.join(", ")}
     on conflict (user_id, entry_date, item) do update set value = excluded.value`,
    values,
  );
}

/** Her entries for one day. */
export function diaryDay(db: Db, userId: string, day: string): Promise<Pick<DiaryEntryRow, "item" | "value">[]> {
  return all(
    db,
    `select item, value from care.diary_entries where user_id = $1 and entry_date = $2::date order by item`,
    [userId, day],
  );
}

/** The days she filled in since `since` (inclusive), newest first. */
export async function diaryDaysSince(db: Db, userId: string, since: string): Promise<string[]> {
  const rows = await all<{ entry_date: string }>(
    db,
    `select distinct entry_date from care.diary_entries
      where user_id = $1 and entry_date >= $2::date
      order by entry_date desc`,
    [userId, since],
  );
  return rows.map((r) => r.entry_date);
}

/** Her energy per day since `since` (for the low-energy rule, TP25b). */
export async function energySince(db: Db, userId: string, since: string): Promise<Record<string, number>> {
  const rows = await all<{ entry_date: string; value: number }>(
    db,
    `select entry_date, value from care.diary_entries
      where user_id = $1 and item = 'energy' and entry_date >= $2::date`,
    [userId, since],
  );
  return Object.fromEntries(rows.map((r) => [r.entry_date, r.value]));
}

/** Every entry since `since` (inclusive): her doctor's 30-day diary rows (TP48). */
export function diaryEntriesSince(db: Db, userId: string, since: string): Promise<Pick<DiaryEntryRow, "entry_date" | "item" | "value">[]> {
  return all(
    db,
    `select entry_date, item, value from care.diary_entries
      where user_id = $1 and entry_date >= $2::date
      order by entry_date, item`,
    [userId, since],
  );
}
