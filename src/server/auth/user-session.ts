import { getSession } from "@/server/auth/session";
import { seedUser } from "@/server/data/users";
import { withUser } from "@/server/db/withUser";

/**
 * Writes the sealed `mandi_session` after Cognito has signed her in. Shared by
 * the hosted-UI callback and the native sign-in, so both make the same
 * session: one hour, Cognito `sub` and email, and the `amr` the caller worked
 * out. First sign-in creates the member profile; existing rows keep their role.
 */
export async function startUserSession(input: {
  sub: string;
  email: string | null;
  amr: string[];
}): Promise<void> {
  await withUser({ id: input.sub, role: "member" }, (db) =>
    seedUser(db, { id: input.sub, email: input.email, language_code: null }),
  );

  const session = await getSession();
  session.user = {
    sub: input.sub,
    email: input.email,
    amr: input.amr,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  delete session.oauth;
  await session.save();
}
