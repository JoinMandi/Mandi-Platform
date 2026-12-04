import { getSession } from "@/server/auth/session";
import { seedUser } from "@/server/data/users";
import { withUser } from "@/server/db/withUser";

/**
 * Writes the sealed `mandi_session` after Cognito has signed her in. Shared by
 * the hosted-UI callback and the native sign-in, so both make the same
 * session: one hour, Cognito `sub` and email, the `amr` the caller worked
 * out, and the access token when there is one. First sign-in creates the member profile; existing rows keep their role.
 */
export async function startUserSession(input: {
  sub: string;
  email: string | null;
  amr: string[];
  /** Cognito's access token, for adding an app from Me. */
  accessToken?: string;
  /** Unix seconds; defaults to one hour from now. Never later than that. */
  expiresAt?: number;
}): Promise<void> {
  await withUser({ id: input.sub, role: "member" }, (db) =>
    seedUser(db, { id: input.sub, email: input.email, language_code: null }),
  );

  const session = await getSession();
  const hourFromNow = Math.floor(Date.now() / 1000) + 3600;
  session.user = {
    sub: input.sub,
    email: input.email,
    amr: input.amr,
    expiresAt: Math.min(input.expiresAt ?? hourFromNow, hourFromNow),
    ...(input.accessToken ? { accessToken: input.accessToken } : {}),
  };
  delete session.oauth;
  await session.save();
}
