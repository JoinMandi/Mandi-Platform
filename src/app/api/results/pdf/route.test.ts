import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { sampleResultsAnswers } from "@/lib/domain/results-pdf";
import { herResultsPdf, resultsPdfLimiter } from "@/server/pdf/her-results";
import { POST } from "./route";

const URL_ = "https://staging.example/api/results/pdf";

function post(body: unknown, opts: { ip?: string; raw?: string } = {}) {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": opts.ip ?? "203.0.113.9" },
    body: opts.raw ?? JSON.stringify(body),
  });
}

beforeEach(() => resultsPdfLimiter.reset());

describe("POST /api/results/pdf (Download it here too)", () => {
  it("gives the same four-page PDF the results email attaches, in her language", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z"), toFake: ["Date"] });
    try {
      const answers = sampleResultsAnswers();
      const res = await POST(post({ answers, lang: "af" }));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toBe('attachment; filename="My-Mandi-uitslae.pdf"');
      const bytes = new Uint8Array(await res.arrayBuffer());
      const emailed = await herResultsPdf(answers, "af");
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4);
      expect(bytes.length).toBe(emailed.content.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an unknown language gets the English PDF", async () => {
    const res = await POST(post({ answers: sampleResultsAnswers(), lang: "xx" }));
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="My-Mandi-results.pdf"');
  });

  it("refuses missing or made-up answers, bad JSON and big bodies", async () => {
    expect((await POST(post({ lang: "en" }))).status).toBe(400);
    expect((await POST(post({ answers: { 9999: 3 }, lang: "en" }))).status).toBe(400);
    expect((await POST(post(null, { raw: "{nope" }))).status).toBe(400);
    expect((await POST(post(null, { raw: "x".repeat(17 * 1024) }))).status).toBe(413);
  });

  it("limits each IP address", async () => {
    for (let i = 0; i < 20; i++) resultsPdfLimiter.allow("198.51.100.7");
    const res = await POST(post({ answers: sampleResultsAnswers(), lang: "en" }, { ip: "198.51.100.7" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
});
