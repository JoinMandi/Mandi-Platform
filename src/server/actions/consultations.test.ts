import { beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie and the
// role lookup beneath them are faked, so these tests exercise the actual
// getSessionUser logic.
type Claims = { sub: string; email: string | null; mfa: boolean };

const { session, account, createConsultation } = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  createConsultation: vi.fn(async () => ({ id: "c1" })),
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
vi.mock("@/server/data/consultations", () => ({
  createConsultation,
  latestConsultationForUser: vi.fn(async () => ({ id: "c1" })),
  setRecordingConsent: vi.fn(),
}));

import { bookConsultation } from "./consultations";

function signIn(role: string, mfa = true) {
  session.claims = { sub: "u1", email: null, mfa };
  account.role = role;
}

beforeEach(() => {
  session.claims = null;
  account.role = "member";
  createConsultation.mockClear();
});

describe("signed out", () => {
  it("bookConsultation fails and writes nothing", async () => {
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res.ok).toBe(false);
    expect(createConsultation).not.toHaveBeenCalled();
  });
});

describe("signed in member", () => {
  it("bookConsultation succeeds when the row is created", async () => {
    signIn("member");
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res).toEqual({ ok: true, id: "c1" });
  });
});
