import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionUser, withUser } = vi.hoisted(() => ({
  getSessionUser: vi.fn(async () => null as unknown),
  withUser: vi.fn(async () => null as unknown),
}));

vi.mock("@/server/auth", () => ({ getSessionUser }));
vi.mock("@/server/db/withUser", () => ({ withUser }));
vi.mock("@/server/data/consultations", () => ({
  createConsultation: vi.fn(),
  latestConsultationForUser: vi.fn(),
  saveOutcome: vi.fn(),
  setRecordingConsent: vi.fn(),
}));
vi.mock("@/server/data/checkins", () => ({ insertCheckin: vi.fn() }));
vi.mock("@/server/data/questionnaire", () => ({ recentResponsesForUser: vi.fn() }));

import { bookConsultation, saveOutcome, submitCheckin } from "./consultations";

beforeEach(() => {
  getSessionUser.mockClear();
  withUser.mockClear();
  getSessionUser.mockResolvedValue(null);
});

describe("signed out", () => {
  it("bookConsultation fails and writes nothing", async () => {
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res.ok).toBe(false);
    expect(withUser).not.toHaveBeenCalled();
  });

  it("saveOutcome fails and writes nothing", async () => {
    const res = await saveOutcome({
      attended: "Yes",
      read_summary: null,
      changed: null,
      treatment: null,
      referral: null,
      follow_up_at: null,
      fee_cents: null,
      usefulness: null,
    });
    expect(res.ok).toBe(false);
    expect(withUser).not.toHaveBeenCalled();
  });

  it("submitCheckin fails and writes nothing", async () => {
    const res = await submitCheckin({ type: "4month", answers: { "1": 2 } });
    expect(res.ok).toBe(false);
    expect(withUser).not.toHaveBeenCalled();
  });
});

describe("signed in", () => {
  it("bookConsultation succeeds when the row is created", async () => {
    getSessionUser.mockResolvedValue({ id: "u1", email: null, role: "member", mfa: true });
    withUser.mockResolvedValue({ id: "c1" });
    const res = await bookConsultation({ doctorName: "Dr Naledi" });
    expect(res).toEqual({ ok: true, id: "c1" });
  });
});
