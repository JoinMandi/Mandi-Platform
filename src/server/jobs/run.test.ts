import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  start: vi.fn(async (_db: unknown, _job: string) => 7),
  finish: vi.fn(async (_db: unknown, _id: number, _r: string, _d: unknown) => {}),
}));
vi.mock("@/server/data/job-runs", () => ({ startJobRun: h.start, finishJobRun: h.finish }));
vi.mock("@/server/db/withUser", () => ({ withService: (fn: (db: unknown) => unknown) => fn({}) }));

import { runJob } from "./run";

describe("runJob", () => {
  it("records a started row, then ok with the job's counts", async () => {
    const res = await runJob("sweep", { run: async () => ({ sent: 2 }) });
    expect(res).toEqual({ ok: true, detail: { sent: 2 } });
    expect(h.start).toHaveBeenCalledWith({}, "sweep");
    expect(h.finish).toHaveBeenCalledWith({}, 7, "ok", { sent: 2 });
  });

  it("records an error with the error's class only, never its message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await runJob("sweep", {
      run: async () => {
        throw new TypeError("failed for her@example.com");
      },
    });
    expect(res).toEqual({ ok: false, error: "TypeError" });
    expect(h.finish).toHaveBeenLastCalledWith({}, 7, "error", { error: "TypeError" });
    expect(JSON.stringify(h.finish.mock.calls)).not.toContain("her@example.com");
  });
});
