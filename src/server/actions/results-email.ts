"use server";

import { randomUUID } from "node:crypto";
import { consentLanguage } from "@/lib/domain/consent";
import { translator } from "@/lib/domain/locale-text";
import { normalisePayerEmail } from "@/lib/domain/payment";
import { RESULTS_EMAILS_PER_DAY, sanitiseAnswers } from "@/lib/domain/results";
import { buildResultsPdfModel, resultsPdfFilename } from "@/lib/domain/results-pdf";
import type { ResultsEmailResult } from "@/lib/types/models";
import { getSessionUser } from "@/server/auth";
import { writeConsent } from "@/server/consents";
import { countVisitorConsentsSince } from "@/server/data/consents";
import { withService, withUser } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { renderResultsPdf } from "@/server/pdf/results-pdf";
import { currentVisitor } from "@/server/visitor";
import en from "../../../public/locales/en/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import af from "../../../public/locales/af/common.json";

const LOCALES = { en, zu, xh, af } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function today(lang: string): string {
  const locale = lang === "af" ? "af-ZA" : "en-ZA";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(new Date());
}

/**
 * "Email me my results" (TP22b). Both ticks are required. Writes C6 through
 * writeConsent, builds her four-page PDF in the language she picked, and
 * queues the results email with the PDF attached in the same transaction,
 * then sends it straight away (the sweep retries if that fails).
 *
 * Her answers come from her device; they are checked against the
 * questionnaire and used only to draw the PDF. Her address goes to the
 * outbox only and is cleared once sent. Nothing here is logged but codes.
 */
export async function emailMyResults(input: {
  email: string;
  lang: string;
  tickResearch: boolean;
  tickHear: boolean;
  answers: unknown;
}): Promise<ResultsEmailResult> {
  if (input.tickResearch !== true || input.tickHear !== true) return { ok: false, error: "ticks" };
  const to = normalisePayerEmail(input.email);
  if (!to) return { ok: false, error: "email" };
  const answers = sanitiseAnswers(input.answers);
  if (!answers) return { ok: false, error: "answers" };
  const lang = consentLanguage(input.lang);

  try {
    const visitor = await currentVisitor();
    if (!visitor) return { ok: false, error: "visitor" };

    const since = new Date(Date.now() - DAY_MS);
    const recent = await withService((db) => countVisitorConsentsSince(db, visitor.visitor_id, "C6", since));
    if (recent >= RESULTS_EMAILS_PER_DAY) return { ok: false, error: "limit" };

    const t = translator(LOCALES[lang], LOCALES.en);
    const pdf = await renderResultsPdf(buildResultsPdfModel(answers, t, { lang, date: today(lang) }));

    const user = await getSessionUser();
    const key = `results:${randomUUID()}`;
    await withUser(user ? { id: user.id, role: user.role } : null, async (db) => {
      await writeConsent(db, {
        code: "C6",
        language: lang,
        userId: user?.id ?? null,
        visitorId: visitor.visitor_id,
      });
      await queueEmail(db, {
        key,
        template: "results",
        lang,
        to,
        params: { joinUrl: `${emailContext().origin}/join/language` },
        attachments: [{ filename: resultsPdfFilename(lang), content_type: "application/pdf", content: pdf }],
      });
    });

    // Send now; if that fails the row stays pending for the sweep.
    await dispatchEmails({ key }).catch((error: unknown) =>
      console.error(`results email dispatch deferred: ${error instanceof Error ? error.name : "error"}`),
    );
    return { ok: true };
  } catch (error) {
    console.error(`results email not queued: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
}
