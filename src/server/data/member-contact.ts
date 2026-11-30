/** Data access — web.member_contact (her optional cellphone, E.164). */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { MemberContactRow } from "@/lib/types/database";

/** Saves her cellphone, or clears it when she left the field empty. */
export async function saveMemberPhone(db: Db, userId: string, phone: string | null): Promise<void> {
  await run(
    db,
    `insert into web.member_contact (user_id, phone)
     values ($1, $2)
     on conflict (user_id) do update set phone = excluded.phone, updated_at = now()`,
    [userId, phone],
  );
}

export async function findMemberContact(db: Db, userId: string): Promise<MemberContactRow | null> {
  return one<MemberContactRow>(db, `select * from web.member_contact where user_id = $1`, [userId]);
}
