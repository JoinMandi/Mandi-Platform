"use server";

import { randomUUID } from "node:crypto";
import { queueEmail } from "@/server/email";
import { insertExhibitionSignup, type SignupSource } from "@/server/data/exhibition-signups";
import { withAnon } from "@/server/db/withUser";
import { EXHIBITION_QUESTION_IDS } from "@/lib/domain/exhibition";
import type { AgeBand, ScoreBand } from "@/lib/types/database";

const KNOWN_LANGS = new Set(["en", "zu", "xh", "af"]);
const BANDS = new Set<ScoreBand>(["mild", "moderate", "significant"]);
const AGE_BANDS = new Set<AgeBand>([
  "20-29", "30-39", "40-44", "45-49", "50-54", "55-59", "60plus", "none",
]);
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const WHATSAPP_RE = /^[+0-9][0-9 ()-]{5,19}$/;

/**
 * Festival email capture: stores the signup and, for the exhibition, queues
 * the "blanket kept" email in the same transaction, so the email exists only
 * if the signup does. The sweep job sends it. The email carries no score,
 * symptom or answer. Best-effort: a failure never strands a visitor. Consent
 * is required at this trust boundary and is recorded on the row.
 */
export async function submitExhibitionSignup(args: {
  email: string;
  whatsapp?: string | null;
  ageBand?: AgeBand | null;
  languageCode: string | null;
  menoScore: number;
  scoreBand: ScoreBand;
  answers: Record<string, unknown>;
  consent: boolean;
  marketingOptIn?: boolean;
  source?: SignupSource;
}): Promise<{ saved: boolean; queued: boolean }> {
  if (!args.consent) return { saved: false, queued: false };
  const source: SignupSource = args.source === "roadmap" ? "roadmap" : "exhibition";
  const email = (args.email ?? "").trim();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { saved: false, queued: false };
  }

  const lang =
    args.languageCode && KNOWN_LANGS.has(args.languageCode) ? args.languageCode : null;
  const scoreBand = BANDS.has(args.scoreBand) ? args.scoreBand : null;
  const menoScore = Math.min(100, Math.max(0, Math.round(args.menoScore)));
  const whatsappRaw = (args.whatsapp ?? "").trim();
  const whatsapp = WHATSAPP_RE.test(whatsappRaw) ? whatsappRaw : null;
  const ageBand = args.ageBand && AGE_BANDS.has(args.ageBand) ? args.ageBand : null;
  const answers =
    source === "roadmap"
      ? (args.answers ?? {})
      : (Object.fromEntries(
          (EXHIBITION_QUESTION_IDS as readonly number[])
            .map((id) => [id, args.answers?.[String(id)] ?? args.answers?.[id as never]])
            .filter(([, v]) => v !== undefined),
        ) as Record<string, unknown>);

  let saved = false;
  let queued = false;
  try {
    await withAnon(async (db) => {
      saved = await insertExhibitionSignup(db, {
        email,
        whatsapp,
        age_band: ageBand,
        language_code: lang,
        meno_score: menoScore,
        score_band: scoreBand,
        answers,
        consent: true,
        marketing_opt_in: args.marketingOptIn === true,
        source,
      });
      if (saved && source === "exhibition") {
        queued = await queueEmail(db, {
          key: `blanket-kept:${randomUUID()}`,
          template: "blanket-kept",
          lang,
          to: email,
        });
      }
    });
  } catch {
    /* best-effort — never strand a visitor at the stand */
    saved = false;
    queued = false;
  }

  return { saved, queued };
}
