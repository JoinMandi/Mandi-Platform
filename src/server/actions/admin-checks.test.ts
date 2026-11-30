import { beforeEach, describe, expect, it, vi } from "vitest";

// The real guards in src/server/auth.ts run; only the session cookie, the role
// lookup and the database wrappers beneath them are faked.
type Claims = { sub: string; email: string | null; mfa: boolean };

const h = vi.hoisted(() => ({
  session: { claims: null as Claims | null },
  account: { role: "member" as string },
  withService: vi.fn(async (fn: (db: unknown) => unknown) => fn({ service: true })),
  latestConsents: vi.fn(async () => [
    { id: "1a2b3c4d", code: "C1", wording_version: "C1-2026-12-14", language: "zu", has_visitor: true, at: "2026-12-14T08:00:00Z" },
  ]),
  latestRuns: vi.fn(async () => [
    { id: "5e6f7a8b", source: "kyknet", status: "submitted", has_visitor: true, at: "2026-12-14T08:20:00Z" },
  ]),
  latestJourneyEvents: vi.fn(async () => [
    { id: "42", step: "joined", from_step: null, price_group: "A", at: "2026-12-14T08:00:01Z" },
  ]),
  latestOutbox: vi.fn(async () => [{ template: "ses-test", status: "sent", at: "2026-12-14T08:30:00Z" }]),
  latestJobRuns: vi.fn(async () => [{ job: "sweep", result: "ok", at: "2026-12-14T08:30:00Z" }]),
  latestPaymentInbox: vi.fn(async () => [
    { provider: "paystack", type: "charge.success", processed: true, at: "2026-12-14T08:40:00Z" },
  ]),
}));

vi.mock("@/server/auth/session", () => ({
  getSession: async () => ({ user: h.session.claims ?? undefined }),
  isExpired: () => false,
  isMfa: (c: Claims | null | undefined) => !!c?.mfa,
}));
vi.mock("@/server/data/users", () => ({
  getUserAccount: async () => ({ role: h.account.role, email: null }),
}));
vi.mock("@/server/db/withUser", () => ({
  withUser: (_ctx: unknown, fn: (db: unknown) => unknown) => fn({}),
  withService: h.withService,
}));
vi.mock("@/server/data/admin-checks", () => ({
  latestConsents: h.latestConsents,
  latestRuns: h.latestRuns,
  latestJourneyEvents: h.latestJourneyEvents,
  latestOutbox: h.latestOutbox,
  latestJobRuns: h.latestJobRuns,
  latestPaymentInbox: h.latestPaymentInbox,
}));

import { fetchAdminChecks } from "./admin-checks";

function signIn(role: string, mfa: boolean) {
  h.session.claims = { sub: "u1", email: null, mfa };
  h.account.role = role;
}

beforeEach(() => {
  h.session.claims = null;
  h.account.role = "member";
  for (const fn of [h.withService, h.latestConsents, h.latestRuns, h.latestJourneyEvents, h.latestOutbox, h.latestJobRuns, h.latestPaymentInbox]) {
    fn.mockClear();
  }
});

function expectNoRead() {
  expect(h.withService).not.toHaveBeenCalled();
  expect(h.latestConsents).not.toHaveBeenCalled();
  expect(h.latestRuns).not.toHaveBeenCalled();
  expect(h.latestJourneyEvents).not.toHaveBeenCalled();
  expect(h.latestOutbox).not.toHaveBeenCalled();
  expect(h.latestJobRuns).not.toHaveBeenCalled();
  expect(h.latestPaymentInbox).not.toHaveBeenCalled();
}

describe("fetchAdminChecks", () => {
  it("refuses a signed-out visitor", async () => {
    await expect(fetchAdminChecks()).rejects.toThrow("Not authenticated");
    expectNoRead();
  });

  it("refuses a member, even with MFA", async () => {
    signIn("member", true);
    await expect(fetchAdminChecks()).rejects.toThrow("Admin access required");
    expectNoRead();
  });

  it("refuses a clinician", async () => {
    signIn("clinician", true);
    await expect(fetchAdminChecks()).rejects.toThrow("Admin access required");
    expectNoRead();
  });

  it.each(["admin", "superadmin"])("refuses an %s without MFA", async (role) => {
    signIn(role, false);
    await expect(fetchAdminChecks()).rejects.toThrow("MFA required");
    expectNoRead();
  });

  it.each(["admin", "superadmin"])("gives an %s with MFA the latest rows, through the service role", async (role) => {
    signIn(role, true);
    const checks = await fetchAdminChecks();
    expect(h.withService).toHaveBeenCalledTimes(1);
    expect(h.latestConsents).toHaveBeenCalledWith({ service: true });
    expect(h.latestRuns).toHaveBeenCalledWith({ service: true });
    expect(h.latestJourneyEvents).toHaveBeenCalledWith({ service: true });
    expect(checks.consents[0]).toMatchObject({ code: "C1", has_visitor: true });
    expect(checks.runs[0]).toMatchObject({ source: "kyknet", status: "submitted" });
    expect(checks.journey[0]).toMatchObject({ step: "joined", price_group: "A" });
    expect(h.latestOutbox).toHaveBeenCalledWith({ service: true });
    expect(h.latestJobRuns).toHaveBeenCalledWith({ service: true });
    expect(checks.outbox[0]).toEqual({ template: "ses-test", status: "sent", at: "2026-12-14T08:30:00Z" });
    expect(checks.jobRuns[0]).toEqual({ job: "sweep", result: "ok", at: "2026-12-14T08:30:00Z" });
    expect(h.latestPaymentInbox).toHaveBeenCalledWith({ service: true });
    expect(checks.paymentInbox[0]).toEqual({ provider: "paystack", type: "charge.success", processed: true, at: "2026-12-14T08:40:00Z" });
  });
});
