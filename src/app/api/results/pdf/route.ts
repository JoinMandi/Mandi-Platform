import { NextResponse } from "next/server";
import { consentLanguage } from "@/lib/domain/consent";
import { RESULTS_PDF_MAX_BYTES } from "@/lib/domain/results-pdf";
import { sanitiseAnswers } from "@/lib/domain/results";
import { clientIpFrom } from "@/lib/domain/signin";
import { herResultsPdf, resultsPdfLimiter as limiter } from "@/server/pdf/her-results";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

function fail(error: string, status: number, extra: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { ...NO_STORE, ...extra } });
}

/**
 * "Download it here too" on the results page: the same four-page PDF the
 * results email attaches, in the language she picked. Her answers live on her
 * device, so the page posts them here; they are checked against the
 * questionnaire, used only to draw the PDF, and never stored or logged.
 */
export async function POST(req: Request) {
  const ip = clientIpFrom(req.headers.get("x-forwarded-for"));
  if (!limiter.allow(ip)) {
    return fail("rate_limited", 429, { "retry-after": String(limiter.retryAfter(ip)) });
  }

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > RESULTS_PDF_MAX_BYTES) return fail("too_large", 413);
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > RESULTS_PDF_MAX_BYTES) return fail("too_large", 413);

  let body: { answers?: unknown; lang?: unknown } | null;
  try {
    body = JSON.parse(raw) as { answers?: unknown; lang?: unknown } | null;
  } catch {
    body = null;
  }
  const answers = sanitiseAnswers(body?.answers);
  if (!answers) return fail("answers", 400);
  const lang = consentLanguage(typeof body?.lang === "string" ? body.lang : null);

  try {
    const pdf = await herResultsPdf(answers, lang);
    return new NextResponse(Buffer.from(pdf.content), {
      status: 200,
      headers: {
        ...NO_STORE,
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${pdf.filename}"`,
      },
    });
  } catch (error) {
    console.error(`results pdf not made: ${error instanceof Error ? error.name : "error"}`);
    return fail("failed", 500);
  }
}
