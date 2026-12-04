/**
 * Her four-page results PDF, in her language, from her (already checked)
 * answers. Server only. The one builder for both the results email's
 * attachment and "Download it here too", so the two are always the same file.
 */
import type { ConsentLanguage } from "@/lib/domain/consent";
import { translator } from "@/lib/domain/locale-text";
import { buildResultsPdfModel, resultsPdfDate, resultsPdfFilename } from "@/lib/domain/results-pdf";
import { RESULTS_PDF_DOWNLOAD_POLICY } from "@/lib/domain/results-pdf";
import { createIpLimiter } from "@/server/ip-limit";
import { renderResultsPdf } from "@/server/pdf/results-pdf";
import en from "../../../public/locales/en/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import af from "../../../public/locales/af/common.json";

const LOCALES = { en, zu, xh, af } as const;

export interface HerResultsPdf {
  filename: string;
  content: Uint8Array;
}

export async function herResultsPdf(
  answers: Record<number, unknown>,
  lang: ConsentLanguage,
  now: Date = new Date(),
): Promise<HerResultsPdf> {
  const t = translator(LOCALES[lang], LOCALES.en);
  const content = await renderResultsPdf(buildResultsPdfModel(answers, t, { lang, date: resultsPdfDate(lang, now) }));
  return { filename: resultsPdfFilename(lang), content };
}

/** POST /api/results/pdf, per IP address. */
export const resultsPdfLimiter = createIpLimiter(RESULTS_PDF_DOWNLOAD_POLICY);
