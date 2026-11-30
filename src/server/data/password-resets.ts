/** Data access — web.password_reset_uses (service role only). */
import type { Db } from "@/server/db/pool";
import { one } from "@/server/db/sql";

/** Marks a reset link used. False when it already was: each link works once. */
export async function markResetLinkUsed(db: Db, nonce: string, userId: string): Promise<boolean> {
  const row = await one<{ nonce: string }>(
    db,
    `insert into web.password_reset_uses (nonce, user_id) values ($1, $2)
     on conflict (nonce) do nothing
     returning nonce`,
    [nonce, userId],
  );
  return row !== null;
}
