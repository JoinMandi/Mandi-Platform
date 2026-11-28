import { beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie and the
// role lookup beneath them are faked, so these tests exercise the actual
// requireAdminAal2 / getSessionUser logic.
type Claims = { sub: string; email: string | null; mfa: boolean };

const { session, account, createConsultation, saveOutcomeRow, insertCheckin } = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  createConsultation: vi.fn(async () => ({ id: "c1" })),
  saveOutcomeRow: vi.fn(async () => ({ id: "o1" })),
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
vi.mock("@/server/data/consultations", () => ({
  createConsultation,
  latestConsultationForUser: vi.fn(async () => ({ id: "c1" })),
  saveOutcome: saveOutcomeRow,
  setRecordingConsent: vi.fn(),
}));
vi.mock("@/server/data/checkins", () => ({ insertCheckin }));
vi.mock("@/server/data/questionnaire", () => ({ recentResponsesForUser: vi.fn() }));

import { bookConsultation, saveOutcome, submitCheckin } from "./consultations";

const outcome = {
  attended: "Yes",
  read_summary: null,
  changed: null,
  treatment: null,
  referral: null,
  follow_up_at: null,
  fee_cents: null,
  usefulness: null,
};

function signIn(role: string, mfa = true) {
  session.claims = { sub: "u1", email: null, mfa };
  account.role = role;
}

beforeEach(() => {
  session.claims = null;
  account.role = "member";
  createConsultation.mockClear();
  saveOutcomeRow.mockClear();
  insertCheckin.mockClear();
});

describe("signed out", () => {
  it("bookConsultation fails and writes nothing", async () => {
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res.ok).toBe(false);
    expect(createConsultation).not.toHaveBeenCalled();
  });

  it("saveOutcome fails and writes nothing", async () => {
    const res = await saveOutcome(outcome);
    expect(res.ok).toBe(false);
    expect(saveOutcomeRow).not.toHaveBeenCalled();
  });

  it("submitCheckin fails and writes nothing", async () => {
    const res = await submitCheckin({ type: "4month", answers: { "1": 2 } });
    expect(res.ok).toBe(false);
    expect(insertCheckin).not.toHaveBeenCalled();
  });
});

describe("saveOutcome is admin-only", () => {
  it("a signed-in member is refused and nothing is written", async () => {
    signIn("member");
    const res = await saveOutcome(outcome);
    expect(res.ok).toBe(false);
    expect(saveOutcomeRow).not.toHaveBeenCalled();
  });

  it("an admin without MFA is refused and nothing is written", async () => {
    signIn("admin", false);
    const res = await saveOutcome(outcome);
    expect(res.ok).toBe(false);
    expect(saveOutcomeRow).not.toHaveBeenCalled();
  });

  it("an admin with MFA can save", async () => {
    signIn("admin");
    const res = await saveOutcome(outcome);
    expect(res).toEqual({ ok: true });
    expect(saveOutcomeRow).toHaveBeenCalledTimes(1);
  });
});

describe("signed in member", () => {
  it("bookConsultation succeeds when the row is created", async () => {
    signIn("member");
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res).toEqual({ ok: true, id: "c1" });
  });
});
