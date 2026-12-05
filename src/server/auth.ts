/**
 * Application-layer auth/role guards. Used by Server Actions and Route
 * Handlers. Identity comes from the sealed Cognito session cookie; the role
 * comes from web.users (the source of truth), never from the token alone.
 */
import { isStaffRole } from "@/lib/domain/signin";
import type { UserRole } from "@/lib/types/database";
import { getSession, isExpired, isMfa } from "@/server/auth/session";
import { getUserAccount } from "@/server/data/users";
import { withUser } from "@/server/db/withUser";

export interface SessionUser {
  id: string;
  email: string | null;
  role: UserRole;
  /** True when the Cognito session completed a TOTP/other MFA challenge. */
  mfa: boolean;
}

/** The signed-in user, or null; also says when a staff session was held back for lack of a code. */
async function readSessionUser(): Promise<{ user: SessionUser | null; needsMfa: boolean }> {
  const session = await getSession();
  const claims = session.user;
  if (!claims || isExpired(claims)) return { user: null, needsMfa: false };

  const account = await withUser({ id: claims.sub, role: "" }, (db) =>
    getUserAccount(db, claims.sub),
  );
  const role = account?.role ?? "member";
  const mfa = isMfa(claims);

  // No staff path without two-factor: a staff session without a TOTP code
  // (say she was made staff after signing in) counts as signed out, so she
  // signs in again and is made to set up her app.
  if (isStaffRole(role) && !mfa) return { user: null, needsMfa: true };

  return {
    user: { id: claims.sub, email: account?.email ?? claims.email, role, mfa },
    needsMfa: false,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  return (await readSessionUser()).user;
}

export async function requireUser(): Promise<SessionUser> {
  const { user, needsMfa } = await readSessionUser();
  if (needsMfa) throw new Error("MFA required (AAL2)");
  if (!user) throw new Error("Not authenticated");
  return user;
}

export async function requireRole(roles: UserRole[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) throw new Error("Insufficient role");
  return user;
}

/** Admin tier = admin OR superadmin (superadmin is a strict superset). */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin" && user.role !== "superadmin") {
    throw new Error("Admin access required");
  }
  return user;
}

/** Admin + a completed MFA challenge. Fails closed when MFA is absent. */
export async function requireAdminAal2(): Promise<SessionUser> {
  const user = await requireAdmin();
  if (!user.mfa) throw new Error("MFA required (AAL2)");
  return user;
}

/** Top tier + MFA. */
export async function requireSuperadmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "superadmin") throw new Error("Superadmin access required");
  if (!user.mfa) throw new Error("MFA required (AAL2)");
  return user;
}

/** Reports the signed-in user's auth posture for the AdminShell gate. */
export async function getAdminAuthStatus(): Promise<{
  signedIn: boolean;
  role: UserRole | null;
  email: string | null;
  mfaAvailable: boolean;
  currentLevel: "aal1" | "aal2" | null;
  nextLevel: "aal1" | "aal2" | null;
  hasFactor: boolean;
}> {
  const user = await getSessionUser();
  if (!user) {
    return {
      signedIn: false,
      role: null,
      email: null,
      mfaAvailable: true,
      currentLevel: null,
      nextLevel: null,
      hasFactor: false,
    };
  }
  const level = user.mfa ? "aal2" : "aal1";
  return {
    signedIn: true,
    role: user.role,
    email: user.email,
    // Staff are made to set up TOTP at sign-in (the pool's MFA is OPTIONAL
    // only for members), so MFA is always available; a session without it is
    // blocked rather than waved through.
    mfaAvailable: true,
    currentLevel: level,
    nextLevel: level,
    hasFactor: user.mfa,
  };
}
