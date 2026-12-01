import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VisitorRow } from "@/lib/types/database";
import type { Db } from "@/server/db/pool";
import { readEmailConfirmToken } from "@/server/auth/email-confirm";

// Cognito, cookies, the session and the email sender are faked. The real
// domain rules, data-layer SQL, writeConsent and queueEmail run against a
// recording database.
type Call = { text: string; values: unknown[] };

const h = vi.hoisted(() => ({
  calls: [] as Call[],
  runner: [] as string[],
  user: null as { id: string; role: string; email: string; mfa: boolean } | null,
  visitor: null as VisitorRow | null,
  step: "paid" as string | null,
  linked: true,
  createMemberAccount: vi.fn(),
  deleteMemberAccount: vi.fn(),
  failOn: null as RegExp | null,
  startPasswordSignIn: vi.fn(),
  advanceSignin: vi.fn(),
  dispatchEmails: vi.fn(async (_opts: { key: string }) => ({ claimed: 1, sent: 1, retry: 0, failed: 0 })),
}));

vi.mock("next/headers", () => ({ headers: () => new Headers({ "x-forwarded-for": "41.0.0.9" }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/auth", () => ({ getSessionUser: async () => h.user }));
vi.mock("@/server/visitor", () => ({ currentVisitor: async () => h.visitor }));
vi.mock("@/server/journey-events", () => ({ currentJourneyStep: async () => h.step }));
vi.mock("@/server/auth/signin-state", () => ({ clearPendingSignin: async () => {} }));
vi.mock("@/server/auth/signin-flow", () => ({ advanceSignin: h.advanceSignin }));
vi.mock("@/server/auth/cognito-native", () => ({
  createMemberAccount: h.createMemberAccount,
  deleteMemberAccount: h.deleteMemberAccount,
  startPasswordSignIn: h.startPasswordSignIn,
  cognitoErrorName: (e: unknown) => (e instanceof Error ? e.name : "UnknownError"),
}));
vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: h.dispatchEmails,
}));

function recordingDb(): Db {
  return {
    query: (async (text: string, values: unknown[] = []) => {
      h.calls.push({ text, values });
      if (h.failOn?.test(text)) throw Object.assign(new Error(`boom her@example.com`), { name: "DatabaseError" });
      if (/update research\.visitors set user_id/.test(text)) {
        return { rows: h.linked ? [{ visitor_id: values[0] }] : [], rowCount: h.linked ? 1 : 0 };
      }
      if (/select \* from research\.visitors where user_id/.test(text)) {
        return { rows: h.visitor ? [h.visitor] : [], rowCount: h.visitor ? 1 : 0 };
      }
      return { rows: [], rowCount: 1 };
    }) as Db["query"],
  };
}
vi.mock("@/server/db/withUser", () => ({
  withService: (fn: (db: Db) => unknown) => {
    h.runner.push("service");
    return fn(recordingDb());
  },
  withUser: (user: { id: string } | null, fn: (db: Db) => unknown) => {
    h.runner.push(`user:${user?.id ?? "anon"}`);
    return fn(recordingDb());
  },
}));

import { resetAttempts } from "@/server/auth/attempts";
import { chooseWhatMatters, createAccount, saveFollowUp, shareSummary } from "./join";

const SUB = "0f1e2d3c-4b5a-4968-8776-655443322110";
const PASSWORD = "Her-0wn-Password";
const VISITOR: VisitorRow = {
  visitor_id: "7a7a7a7a-1111-4111-8111-111111111111",
  price_group: "A",
  source: "direct",
  landing_path: null,
  landing_host: null,
  first_seen_at: "2026-11-01T00:00:00Z",
  user_id: null,
  paid_reason: null,
  paid_reason_at: null,
  pilot_number: null,
};
const RUN = { 1: 52, 6: 3, 7: 2, 17: 0 };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function run(promise: Promise<unknown>): Promise<{ state?: unknown; redirect?: string }> {
  try {
    return { state: await promise };
  } catch (error) {
    const path = (error as { path?: string }).path;
    if (path) return { redirect: path };
    throw error;
  }
}

const accountForm = (extra: Record<string, string> = {}) =>
  form({
    email: " Her@Example.com ",
    password: PASSWORD,
    c2: "on",
    lang: "af",
    runs: JSON.stringify([{ answers: RUN, completedAt: "2026-11-20T08:00:00.000Z" }, { answers: { 6: 1 } }]),
    ...extra,
  });

const sqlOf = (pattern: RegExp) => h.calls.filter((c) => pattern.test(c.text));
const logs = {
  warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
  error: vi.spyOn(console, "error").mockImplementation(() => {}),
};

beforeEach(() => {
  vi.stubEnv("NATIVE_SIGNIN_ENABLED", "true");
  vi.stubEnv("SESSION_SECRET", "s".repeat(40));
  vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
  vi.stubEnv("WHATSAPP_NUMBER", "");
  resetAttempts();
  h.calls = [];
  h.runner = [];
  h.user = null;
  h.visitor = { ...VISITOR };
  h.step = "paid";
  h.linked = true;
  h.createMemberAccount.mockReset().mockResolvedValue(SUB);
  h.deleteMemberAccount.mockReset().mockResolvedValue(undefined);
  h.failOn = null;
  h.startPasswordSignIn.mockReset().mockResolvedValue({ challengeName: "MFA_SETUP", session: "S" });
  h.advanceSignin.mockReset().mockResolvedValue({ path: "/signin/set-up-app" });
  h.dispatchEmails.mockClear();
  logs.warn.mockClear();
  logs.error.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

function expectNothingSheTypedLogged() {
  const logged = JSON.stringify([logs.warn.mock.calls, logs.error.mock.calls]);
  for (const secret of [PASSWORD, "her@example.com", "082"]) expect(logged).not.toContain(secret);
}

describe("createAccount (TP21, C2)", () => {
  it("creates her account, keeps everything in it, then sets up her app", async () => {
    const result = await run(createAccount({}, accountForm()));
    expect(result).toEqual({ redirect: "/signin/set-up-app" });
    expect(h.createMemberAccount).toHaveBeenCalledWith("her@example.com", PASSWORD);

    // Her profile, her visitor linked, the runs her visitor started.
    expect(sqlOf(/insert into web\.users/)[0].values).toEqual([SUB, "her@example.com", "af"]);
    expect(sqlOf(/update research\.visitors set user_id/)[0].values).toEqual([VISITOR.visitor_id, SUB]);
    expect(sqlOf(/update web\.questionnaire_runs set user_id/)[0].values).toEqual([VISITOR.visitor_id, SUB]);

    // Both runs kept on her device, as her own responses, scored on the server.
    const responses = sqlOf(/insert into care\.questionnaire_responses/);
    expect(responses).toHaveLength(2);
    expect(responses[0].values[2]).toBe(SUB);
    expect(responses[0].values[11]).toBe("2026-11-20T08:00:00.000Z");
    expect(typeof responses[0].values[5]).toBe("number");

    // C2 with its wording version, in Afrikaans.
    const consent = sqlOf(/insert into care\.consent_records/)[0].values;
    expect(consent[1]).toBe("C2");
    expect(consent[3]).toBe("C2-2026-11-30");
    expect(consent[5]).toBe("af");
    expect(consent[6]).toBe(SUB);
    expect(consent[8]).toBe(VISITOR.visitor_id);

    // The welcome email, once per account, in her language, with a confirm link and no WhatsApp card.
    const email = sqlOf(/insert into web\.email_outbox/)[0].values;
    expect(email.slice(0, 4)).toEqual([`welcome:${SUB}`, "welcome", "af", "her@example.com"]);
    const params = JSON.parse(String(email[4]));
    expect(params).not.toHaveProperty("hermiWhatsApp");
    const token = new URL(params.confirmUrl).searchParams.get("token");
    expect(params.confirmUrl).toMatch(/^https:\/\/staging\.joinmandi\.co\.za\/join\/confirm-email\?token=/);
    expect(readEmailConfirmToken(token)).toBe(SUB);
    expect(h.dispatchEmails).toHaveBeenCalledWith({ key: `welcome:${SUB}` });

    // All in one service transaction, then the first sign-in heads for what matters most.
    expect(h.runner).toEqual(["service"]);
    expect(h.advanceSignin).toHaveBeenCalledWith(expect.anything(), {
      email: "her@example.com",
      username: "her@example.com",
      next: "/join/what-matters",
      passedTotp: false,
    });
    expectNothingSheTypedLogged();
  });

  it("gives the same run the same id, so sending it again stores it once", async () => {
    await run(createAccount({}, accountForm()));
    const first = sqlOf(/insert into care\.questionnaire_responses/).map((c) => c.values[0]);
    h.calls = [];
    resetAttempts();
    await run(createAccount({}, accountForm()));
    const second = sqlOf(/insert into care\.questionnaire_responses/).map((c) => c.values[0]);
    expect(second).toEqual(first);
    expect(sqlOf(/insert into care\.questionnaire_responses/)[0].text).toMatch(/on conflict \(id\) do nothing/);
  });

  it("adds Hermi's WhatsApp to the welcome email when the server setting has it", async () => {
    vi.stubEnv("WHATSAPP_NUMBER", "082 000 0000");
    await run(createAccount({}, accountForm({ lang: "zu" })));
    const email = sqlOf(/insert into web\.email_outbox/)[0].values;
    expect(email[2]).toBe("en"); // after the paywall: English or Afrikaans
    expect(JSON.parse(String(email[4])).hermiWhatsApp).toBe("+27820000000");
  });

  it.each([
    [{ c2: "" }, "tick"],
    [{ email: "not-an-email" }, "email"],
    [{ password: "short" }, "weakPassword"],
  ])("refuses %j with %s and makes no account", async (extra, error) => {
    expect(await run(createAccount({}, accountForm(extra)))).toEqual({ state: { error } });
    expect(h.createMemberAccount).not.toHaveBeenCalled();
    expect(h.calls).toEqual([]);
  });

  it("only after she has paid", async () => {
    h.step = "paywall_seen";
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "notPaid" } });
    h.visitor = null;
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "notPaid" } });
    expect(h.createMemberAccount).not.toHaveBeenCalled();
  });

  it("says so when there's already an account, and writes nothing", async () => {
    h.createMemberAccount.mockRejectedValue(Object.assign(new Error("User account already exists"), { name: "UsernameExistsException" }));
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "exists" } });
    expect(h.calls).toEqual([]);
    expectNothingSheTypedLogged();
  });

  it("never makes a second account for one payment: a linked visitor signs in instead", async () => {
    h.visitor = { ...VISITOR, user_id: SUB };
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "exists" } });
    expect(h.createMemberAccount).not.toHaveBeenCalled();
    expect(h.calls).toEqual([]);
  });

  it("deletes the new Cognito user when keeping her data fails, so she can try again", async () => {
    h.failOn = /insert into care\.consent_records/;
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "unavailable" } });
    expect(h.deleteMemberAccount).toHaveBeenCalledWith(SUB);
    expect(h.startPasswordSignIn).not.toHaveBeenCalled();
    expect(h.dispatchEmails).not.toHaveBeenCalled();
    expect(JSON.stringify(logs.error.mock.calls)).toContain("DatabaseError");
    expectNothingSheTypedLogged();
  });

  it("still answers when removing the unkept account fails too, logging names only", async () => {
    h.failOn = /insert into web\.users/;
    h.deleteMemberAccount.mockRejectedValue(Object.assign(new Error("denied for her@example.com"), { name: "AccessDeniedException" }));
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "unavailable" } });
    expect(JSON.stringify(logs.error.mock.calls)).toContain("AccessDeniedException");
    expectNothingSheTypedLogged();
  });

  it("sends her to sign in if the first sign-in doesn't go through", async () => {
    h.startPasswordSignIn.mockRejectedValue(Object.assign(new Error("x"), { name: "NotAuthorizedException" }));
    expect(await run(createAccount({}, accountForm()))).toEqual({ redirect: "/signin?next=%2Fjoin%2Fwhat-matters" });
  });

  it("does nothing when native sign-in is switched back to the hosted page", async () => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", "false");
    expect(await run(createAccount({}, accountForm()))).toEqual({ state: { error: "unavailable" } });
  });
});

describe("chooseWhatMatters (TP34)", () => {
  beforeEach(() => {
    h.user = { id: SUB, role: "member", email: "her@example.com", mfa: true };
  });

  it("saves paid_reason and goes on to follow-up contact", async () => {
    expect(await run(chooseWhatMatters({}, form({ reason: "diary" })))).toEqual({ redirect: "/join/follow-up" });
    expect(sqlOf(/update research\.visitors set paid_reason/)[0].values).toEqual([VISITOR.visitor_id, "diary"]);
  });

  it("asks her to choose one", async () => {
    expect(await run(chooseWhatMatters({}, form({ reason: "spa" })))).toEqual({ state: { error: "choose" } });
  });

  it("sends her to sign in when she isn't", async () => {
    h.user = null;
    expect(await run(chooseWhatMatters({}, form({ reason: "doctor" })))).toEqual({
      redirect: "/auth/login?next=%2Fjoin%2Fwhat-matters",
    });
  });
});

describe("saveFollowUp (TP35, C5)", () => {
  beforeEach(() => {
    h.user = { id: SUB, role: "member", email: "her@example.com", mfa: true };
  });

  it.each([
    ["doctor", "/join/share"],
    ["diary", "/my-journey/diary"],
    ["learn", "/my-journey/learn#lesson-1"],
  ] as const)("writes C5 with the channels and goes on (%s)", async (reason, next) => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: reason };
    const result = await run(saveFollowUp({}, form({ checkIns: "on", whatsapp: "on", phone: "082 000 0000", lang: "en" })));
    expect(result).toEqual({ redirect: next });
    const consent = sqlOf(/insert into care\.consent_records/)[0].values;
    expect(consent[1]).toBe("C5");
    expect(consent[3]).toBe("C5-2026-11-30");
    expect(consent[9]).toEqual(["email", "whatsapp"]);
    expect(sqlOf(/insert into web\.member_contact/)[0].values).toEqual([SUB, "+27820000000"]);
    expect(h.runner).toContain(`user:${SUB}`);
  });

  it("WhatsApp starts unticked: email only, no phone kept", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "diary" };
    await run(saveFollowUp({}, form({ checkIns: "on", phone: "" })));
    expect(sqlOf(/insert into care\.consent_records/)[0].values[9]).toEqual(["email"]);
    expect(sqlOf(/member_contact/)).toEqual([]);
  });

  it("writes no C5 when she ticks nothing", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "learn" };
    expect(await run(saveFollowUp({}, form({})))).toEqual({ redirect: "/my-journey/learn#lesson-1" });
    expect(sqlOf(/consent_records/)).toEqual([]);
  });

  it("needs a cellphone for WhatsApp", async () => {
    expect(await run(saveFollowUp({}, form({ whatsapp: "on" })))).toEqual({ state: { error: "whatsappPhone" } });
    expect(await run(saveFollowUp({}, form({ phone: "021 000 0000" })))).toEqual({ state: { error: "phone" } });
    expect(h.calls).toEqual([]);
  });
});

describe("shareSummary (TP30, C3)", () => {
  beforeEach(() => {
    h.user = { id: SUB, role: "member", email: "her@example.com", mfa: true };
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "doctor" };
  });

  it("writes C3 and goes to her next four months", async () => {
    expect(await run(shareSummary({}, form({ c3: "on", lang: "af" })))).toEqual({ redirect: "/join/next-months" });
    const consent = sqlOf(/insert into care\.consent_records/)[0].values;
    expect(consent.slice(1, 4)).toEqual(["C3", "granted", "C3-2026-11-30"]);
    expect(consent[5]).toBe("af");
    expect(consent[9]).toBeNull();
  });

  it("needs the tick", async () => {
    expect(await run(shareSummary({}, form({})))).toEqual({ state: { error: "tick" } });
    expect(h.calls).toEqual([]);
  });
});

describe("#pilot-alerts from joining (TP65)", () => {
  const alerts = () => sqlOf(/insert into web\.alert_outbox/).map((c) => c.values);

  beforeEach(() => {
    h.user = { id: SUB, role: "member", email: "her@example.com", mfa: true };
  });

  it("C3 on the doctor path queues 'New member to match' with group and language, pilot ID only", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "doctor", pilot_number: 142 };
    expect(await run(shareSummary({}, form({ c3: "on", lang: "af" })))).toEqual({ redirect: "/join/next-months" });
    expect(alerts()).toEqual([
      [`match-needed:${VISITOR.visitor_id}`, "match-needed", "New member to match with a doctor. P-0142, R99 group, Afrikaans."],
    ]);
    expect(JSON.stringify(alerts())).not.toContain("her@example.com");
  });

  it("no match alert once she is past paid (already matched)", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "doctor", pilot_number: 142 };
    h.step = "matched";
    await run(shareSummary({}, form({ c3: "on", lang: "en" })));
    expect(alerts()).toEqual([]);
  });

  it.each([
    ["diary", "Payment received. P-0142, R99 group. Chose: daily diary."],
    ["learn", "Payment received. P-0142, R99 group. Chose: Menopause 101."],
  ] as const)("choosing %s after paying queues 'Payment received'", async (reason, text) => {
    h.visitor = { ...VISITOR, user_id: SUB, pilot_number: 142 };
    expect(await run(chooseWhatMatters({}, form({ reason })))).toEqual({ redirect: "/join/follow-up" });
    expect(alerts()).toEqual([[`payment-received:${VISITOR.visitor_id}`, "payment-received", text]]);
  });

  it("choosing a doctor waits for C3; nothing before she has paid", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, pilot_number: 142 };
    await run(chooseWhatMatters({}, form({ reason: "doctor" })));
    h.step = "paywall_seen";
    await run(chooseWhatMatters({}, form({ reason: "diary" })));
    expect(alerts()).toEqual([]);
  });

  it("an alert that fails never stops her", async () => {
    h.visitor = { ...VISITOR, user_id: SUB, paid_reason: "doctor", pilot_number: 142 };
    h.failOn = /alert_outbox/;
    expect(await run(shareSummary({}, form({ c3: "on", lang: "en" })))).toEqual({ redirect: "/join/next-months" });
    expectNothingSheTypedLogged();
  });
});
