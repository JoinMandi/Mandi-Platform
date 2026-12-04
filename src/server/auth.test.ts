import { beforeEach, describe, expect, it, vi } from "vitest";

// The sealed session and the role lookup are faked; the real guards run.
const h = vi.hoisted(() => ({
  amr: [] as string[],
  role: "member" as string,
}));

vi.mock("@/server/auth/session", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/auth/session")>();
  return {
    isMfa: real.isMfa,
    isExpired: real.isExpired,
    getSession: async () => ({
      user: { sub: "uuid-1", email: "a@joinmandi.com", amr: h.amr, expiresAt: Math.floor(Date.now() / 1000) + 600 },
    }),
  };
});
vi.mock("@/server/data/users", () => ({
  getUserAccount: async () => ({ role: h.role, email: "a@joinmandi.com" }),
}));
vi.mock("@/server/db/withUser", () => ({
  withUser: async (_who: unknown, fn: (db: unknown) => unknown) => fn({}),
}));

import { getSessionUser, requireAdminAal2 } from "./auth";

const PASSWORD_ONLY = ["PASSWORD"];
const WITH_CODE = ["PASSWORD", "SOFTWARE_TOKEN_MFA"];

beforeEach(() => {
  h.amr = PASSWORD_ONLY;
  h.role = "member";
});

describe("no staff path without two-factor", () => {
  it("a member is signed in with her password only", async () => {
    expect(await getSessionUser()).toMatchObject({ role: "member", mfa: false });
  });

  it.each(["admin", "clinician", "superadmin"])("a %s session without a code counts as signed out", async (role) => {
    h.role = role;
    expect(await getSessionUser()).toBeNull();
  });

  it("an admin with a code passes the admin gate", async () => {
    h.role = "admin";
    h.amr = WITH_CODE;
    await expect(requireAdminAal2()).resolves.toMatchObject({ role: "admin", mfa: true });
  });

  it("the admin gate refuses an admin session without SOFTWARE_TOKEN_MFA", async () => {
    h.role = "admin";
    await expect(requireAdminAal2()).rejects.toThrow("MFA required");
  });
});
