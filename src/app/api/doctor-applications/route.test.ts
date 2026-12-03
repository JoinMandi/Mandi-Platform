import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  insert: vi.fn(async (..._args: unknown[]): Promise<boolean> => true),
  send: vi.fn(async (..._args: unknown[]) => ({ ok: true as const, messageId: "m-1" })),
}));

vi.mock("@/server/db/withUser", () => ({
  withAnon: (fn: (db: unknown) => unknown) => fn({}),
  withService: (fn: (db: unknown) => unknown) => fn({}),
}));
vi.mock("@/server/data/exhibition-signups", () => ({
  insertExhibitionSignup: h.insert,
}));
vi.mock("@/server/integrations/ses-mailer", () => ({
  getMailer: () => ({ send: h.send }),
}));

import { doctorApplicationLimiter, resetAlertCooldown } from "@/server/doctor-applications";
import { OPTIONS, POST } from "./route";

const ORIGIN = "https://joinmandi.com";
const WWW = "https://www.joinmandi.com";
const URL_ = "https://staging.example/api/doctor-applications";

const valid = {
  name: "Dr Sample Person",
  hpcsa: "mp 0123456",
  email: "Sample@Example.test",
  phone: "+27 00 000 0000",
  training: "BMS course",
  languages: ["English", "isiZulu", "Klingon"],
  consent: true,
  contactConsent: true,
};

function post(body: unknown, opts: { origin?: string | null; ip?: string; raw?: string } = {}) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": opts.ip ?? "203.0.113.1",
  };
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin) headers.origin = origin;
  return new Request(URL_, { method: "POST", headers, body: opts.raw ?? JSON.stringify(body) });
}

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  doctorApplicationLimiter.reset();
  resetAlertCooldown();
  h.insert.mockReset();
  h.insert.mockResolvedValue(true);
  h.send.mockClear();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/doctor-applications", () => {
  it("stores a valid application as a lead and answers 201 for joinmandi.com", async () => {
    const res = await POST(post(valid));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);

    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.insert.mock.calls[0][1]).toEqual({
      email: "sample@example.test",
      whatsapp: "+27 00 000 0000",
      age_band: null,
      language_code: null,
      meno_score: null,
      score_band: null,
      answers: {
        kind: "doctor-application",
        name: "Dr Sample Person",
        hpcsa: "MP 0123456",
        training: "BMS course",
        languages: ["English", "isiZulu"],
        contactConsent: true,
      },
      consent: true,
      marketing_opt_in: true,
      source: "doctor-application",
    });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("accepts www.joinmandi.com too, and echoes that origin back", async () => {
    const res = await POST(post(valid, { origin: WWW }));
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBe(WWW);
    expect(res.headers.get("vary")).toBe("Origin");
  });

  it("refuses an invalid application with the form's message and stores nothing", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ ...valid, name: "D" }, "Please enter your full name."],
      [{ ...valid, hpcsa: "0123456" }, "Please enter your HPCSA number as MP followed by 7 digits."],
      [{ ...valid, email: "not-an-email" }, "Please enter a valid email address."],
      [{ ...valid, phone: "123" }, "Please enter a mobile number."],
      [{ ...valid, consent: false }, "Please agree to the POPIA notice to apply."],
      [{ ...valid, name: 42 }, "Please enter your full name."],
    ];
    for (const [body, message] of cases) {
      const res = await POST(post(body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: message });
    }
    const notJson = await POST(post(null, { raw: "name=Dr" }));
    expect(notJson.status).toBe(400);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("refuses any other origin, or none, and stores nothing", async () => {
    for (const origin of [
      "https://evil.example",
      "http://joinmandi.com",
      "https://joinmandi.com:8443",
      "https://joinmandi.com.evil.example",
      "https://staging.joinmandi.com",
      null,
    ]) {
      const res = await POST(post(valid, { origin }));
      expect(res.status).toBe(403);
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    }
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("answers the preflight for joinmandi.com and www only", async () => {
    for (const origin of [ORIGIN, WWW]) {
      const ok = OPTIONS(new Request(URL_, { method: "OPTIONS", headers: { origin } }));
      expect(ok.status).toBe(204);
      expect(ok.headers.get("access-control-allow-origin")).toBe(origin);
      expect(ok.headers.get("access-control-allow-methods")).toBe("POST");
      expect(ok.headers.get("access-control-allow-headers")).toBe("content-type");
    }

    const bad = OPTIONS(new Request(URL_, { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
    expect(bad.status).toBe(403);
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("rate-limits per IP: the 11th request in 15 minutes is a 429", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await POST(post(valid, { ip: "198.51.100.7" }))).status).toBe(201);
    }
    const limited = await POST(post(valid, { ip: "198.51.100.7" }));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(h.insert).toHaveBeenCalledTimes(10);

    // Another address is unaffected. Caddy appends the real one last.
    const other = await POST(post(valid, { ip: "198.51.100.7, 198.51.100.8" }));
    expect(other.status).toBe(201);
  });

  it("refuses a body over the size limit", async () => {
    const res = await POST(post({ ...valid, training: "x".repeat(9000) }));
    expect(res.status).toBe(413);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("on a failed save: 503, logs the Postgres code only, alerts Busi once with nothing about her", async () => {
    vi.stubEnv("DOCTOR_APPLICATION_ALERT_TO", "busi@example.test");
    const pgError = Object.assign(new Error('null value in column "email" violates not-null: sample@example.test'), {
      severity: "ERROR",
      code: "23502",
    });
    h.insert.mockRejectedValue(pgError);

    const res = await POST(post(valid));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "unavailable" });
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);

    const logged = errors.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toBe("[doctor-application] not saved: 23502");

    expect(h.send).toHaveBeenCalledTimes(1);
    const mail = h.send.mock.calls[0][0] as { to: string; subject: string; text: string; html: string };
    expect(mail.to).toBe("busi@example.test");
    expect(mail.subject).toBe("A doctor application didn't save");
    const everything = JSON.stringify(mail).toLowerCase();
    for (const personal of ["sample@example.test", "dr sample person", "0123456", "000 0000", "bms course"]) {
      expect(everything).not.toContain(personal);
    }

    // A second failure within the cooldown logs again but doesn't email again.
    await POST(post(valid, { ip: "203.0.113.2" }));
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledTimes(2);
  });

  it("logs the error name when it isn't a Postgres error, and when nothing was inserted", async () => {
    h.insert.mockRejectedValueOnce(Object.assign(new Error("connect ECONNREFUSED"), { name: "ConnectionError" }));
    expect((await POST(post(valid))).status).toBe(503);
    h.insert.mockResolvedValueOnce(false);
    expect((await POST(post(valid))).status).toBe(503);
    expect(errors.mock.calls.map((c) => c.join(" "))).toEqual([
      "[doctor-application] not saved: ConnectionError",
      "[doctor-application] not saved: NotInserted",
    ]);
  });
});
