/**
 * The one way to write a consent row (C1–C6). It looks up the code's wording
 * version, hashes the exact text she saw in her language, and appends the row
 * to care.consent_records. Callers pick the client (`withUser` / `withAnon`).
 */
import { createHash } from "node:crypto";
import {
  consentLanguage,
  wordingFor,
  wordingText,
  type ConsentCode,
  type ConsentLanguage,
} from "@/lib/domain/consent";
import type { ContactChannel } from "@/lib/domain/joining";
import { insertConsentRecord } from "@/server/data/consents";
import type { Db } from "@/server/db/pool";
import en from "../../public/locales/en/common.json";
import zu from "../../public/locales/zu/common.json";
import xh from "../../public/locales/xh/common.json";
import af from "../../public/locales/af/common.json";

const LOCALES: Record<ConsentLanguage, unknown> = { en, zu, xh, af };

export type ConsentInput = {
  code: ConsentCode;
  language: string | null;
  action?: "granted" | "withdrawn";
  userId?: string | null;
  runId?: string | null;
  visitorId?: string | null;
  /** C5 only: the channels she ticked. */
  channels?: ContactChannel[] | null;
};

/** Version and sha256 of the wording for a code in a language. */
export function consentWordingProof(code: ConsentCode, language: string | null) {
  const wording = wordingFor(code);
  const lang = consentLanguage(language);
  const text = wordingText(wording, LOCALES[lang], LOCALES.en);
  return {
    version: wording.version,
    language: lang,
    hash: createHash("sha256").update(text, "utf8").digest("hex"),
  };
}

export async function writeConsent(db: Db, input: ConsentInput): Promise<string> {
  if (input.channels && input.code !== "C5") throw new Error(`consent ${input.code} takes no channels`);
  const proof = consentWordingProof(input.code, input.language);
  return insertConsentRecord(db, {
    consent_code: input.code,
    action: input.action ?? "granted",
    wording_version: proof.version,
    wording_hash: proof.hash,
    language_code: proof.language,
    user_id: input.userId ?? null,
    run_id: input.runId ?? null,
    visitor_id: input.visitorId ?? null,
    channels: input.code === "C5" ? (input.channels ?? []).filter((c, i, all) => all.indexOf(c) === i) : null,
  });
}
