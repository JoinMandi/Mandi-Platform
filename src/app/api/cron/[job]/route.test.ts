import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "s".repeat(48);
const h = vi.hoisted(() => ({
  runJob: vi.fn(async (_name: string, _job: unknown) => ({ ok: true as const, detail: { sent: 1 } })),
  secretFails: false,
}));

vi.mock("@/server/integrations/cron-secret", async (orig) => ({
  ...(await orig<typeof import("@/server/integrations/cron-secret")>()),
  getCronSecret: async () => {
    if (h.secretFails) throw new Error("no secret");
    return SECRET;
  },
}));
vi.mock("@/server/jobs/run", () => ({ runJob: h.runJob }));
vi.mock("@/server/email", () => ({ dispatchEmails: vi.fn() }));

import { POST } from "./route";

function call(job: string, auth?: string) {
  const headers = new Headers();
  if (auth !== undefined) headers.set("authorization", auth);
  return POST(new Request(`http://x/api/cron/${job}`, { method: "POST", headers }), { params: { job } });
}

beforeEach(() => {
  h.runJob.mockClear();
  h.secretFails = false;
});

describe("POST /api/cron/[job]", () => {
  it.each([
    ["no header", undefined],
    ["an empty bearer", "Bearer "],
    ["the wrong secret", "Bearer nope"],
    ["the secret without Bearer", SECRET],
  ])("returns 401 with %s, and runs nothing", async (_label, auth) => {
    const res = await call("sweep", auth);
    expect(res.status).toBe(401);
    expect(h.runJob).not.toHaveBeenCalled();
  });

  it("returns 401 for an unknown job without the secret (job names aren't revealed)", async () => {
    expect((await call("nope")).status).toBe(401);
  });

  it("returns 404 for an unknown job with the secret", async () => {
    expect((await call("nope", `Bearer ${SECRET}`)).status).toBe(404);
    expect(h.runJob).not.toHaveBeenCalled();
  });

  it("returns 503 and runs nothing if the secret can't be read", async () => {
    h.secretFails = true;
    expect((await call("sweep", `Bearer ${SECRET}`)).status).toBe(503);
    expect(h.runJob).not.toHaveBeenCalled();
  });

  it.each(["sweep", "daily-digest"])("runs %s with the secret", async (job) => {
    const res = await call(job, `Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(h.runJob).toHaveBeenCalledWith(job, expect.anything());
  });

  it("returns 500 when the job fails", async () => {
    h.runJob.mockResolvedValueOnce({ ok: false, error: "Error" } as never);
    expect((await call("sweep", `Bearer ${SECRET}`)).status).toBe(500);
  });
});
