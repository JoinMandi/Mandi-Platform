"use server";

import { getSessionUser } from "@/server/auth";
import type { UserRole } from "@/lib/types/database";

/** Role and MFA posture for the admin shell. */
export async function fetchAdminContext(): Promise<{
  signedIn: boolean;
  role: UserRole | null;
  isSuperadmin: boolean;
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
      isSuperadmin: false,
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
    isSuperadmin: user.role === "superadmin",
    email: user.email,
    mfaAvailable: true,
    currentLevel: level,
    nextLevel: level,
    hasFactor: user.mfa,
  };
}
