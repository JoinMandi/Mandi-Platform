import { beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie and the
// role lookup beneath them are faked, so these tests exercise the actual
// requireAdminAal2 / getSessionUser logic.
type Claims = { sub: string; email: string | null; mfa: boolean };

const { session, account, insertCheckin } = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  insertCheckin: vi.fn(async () => ({ id: "k1" })),
}));

vi.mock("@/server/auth/session", () => ({
  getSession: async () => ({ user: session.claims ?? undefined }),
  isExpired: () => false,
  isMfa: (c: Claims | null | undefined) => !!c?.mfa,
}));
vi.mock("@/server/data/users", () => ({
  getUserAccount: async () => ({ role: account.role, email: null }),
}));
vi.mock("@/server/db/withUser", () => ({
  withUser: (_ctx: unknown, fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/checkins", () => ({ insertCheckin }));
vi.mock("@/server/data/questionnaire", () => ({ recentResponsesForUser: vi.fn() }));

import { submitCheckin } from "./consultations";

function signIn(role: string, mfa = true) {
  session.claims = { sub: "u1", email: null, mfa };
  account.role = role;
}

beforeEach(() => {
  session.claims = null;
  account.role = "member";
  insertCheckin.mockClear();
});

describe("signed out", () => {
  it("submitCheckin fails and writes nothing", async () => {
    const res = await submitCheckin({ type: "6week", answers: { q1: 2 } });
    expect(res.ok).toBe(false);
    expect(insertCheckin).not.toHaveBeenCalled();
  });
});

describe("signed in member", () => {
  it("submitCheckin saves her check-in", async () => {
    signIn("member");
    const res = await submitCheckin({ type: "6week", answers: { q1: 2 } });
    expect(res).toEqual({ ok: true });
    expect(insertCheckin).toHaveBeenCalledTimes(1);
  });
});
