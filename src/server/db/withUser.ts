import { getAppPool, getServicePool, type Db } from "@/server/db/pool";

export type RequestUser = { id: string; role: string } | null;

/**
 * Runs `fn` in a transaction on the app-role pool with the request identity set
 * as transaction-local GUCs. RLS policies read them through
 * `web.current_user_id()` / `web.user_role()`.
 *
 * Every request that touches user data must go through here (or through
 * `withService` for privileged operations). Without it, RLS sees an anonymous
 * caller and returns no rows.
 */
export async function withUser<T>(
  user: RequestUser,
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  const client = await getAppPool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [
      user?.id ?? "",
    ]);
    await client.query("select set_config('app.user_role', $1, true)", [
      user?.role ?? "",
    ]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * A doctor's private link (Stage 7a, /d/[token]). Doctors are not users: the
 * request runs on the app role with no user and no role, and `app.doctor_link`
 * set to the SHA-256 of the token. RLS lets that link read her summary data
 * only while it is live (care.doctor_link_member(), migration 0019).
 */
export async function withDoctorLink<T>(
  tokenHash: string,
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) throw new Error("not a doctor link hash");
  const client = await getAppPool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', '', true), set_config('app.user_role', '', true)");
    await client.query("select set_config('app.doctor_link', $1, true)", [tokenHash]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * A doctor's onboarding link (Stage 7c, /d/welcome/[token]). Like a doctor
 * link: no user and no role, and `app.onboarding_link` set to the SHA-256 of
 * the token. RLS lets the link read and update that one doctor's profile and
 * onboarding answers, only while the link is live (not cancelled, not
 * expired, the doctor not yet live): web.onboarding_link_doctor(), 0020.
 */
export async function withOnboardingLink<T>(
  tokenHash: string,
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) throw new Error("not an onboarding link hash");
  const client = await getAppPool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', '', true), set_config('app.user_role', '', true)");
    await client.query("select set_config('app.onboarding_link', $1, true)", [tokenHash]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Anonymous read/write (public pages, questionnaire funnel). Still RLS-bound. */
export function withAnon<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withUser(null, fn);
}

/**
 * Privileged path. The service role has no BYPASSRLS on RDS; instead it sets
 * `app.user_role = 'service'` and the policies grant it the narrow operations
 * it needs (user deletion, audit writes, invite seeding).
 */
export async function withService<T>(
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  const client = await getServicePool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', '', true)");
    await client.query("select set_config('app.user_role', 'service', true)");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
