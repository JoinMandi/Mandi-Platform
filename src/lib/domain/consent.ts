/**
 * Consent codes C1–C6 and the wording each one was given under. Pure — no I/O.
 *
 * A consent row records the wording version she agreed to plus a hash of the
 * exact text she saw in her language. The text itself lives in
 * public/locales/{lang}/common.json under the keys listed here.
 *
 * When you change any of a code's locale strings, bump its `version`. The
 * consent wording test pins the hashes per version and fails until you do.
 */

export const CONSENT_CODES = ["C1", "C2", "C3", "C4", "C5", "C6"] as const;
export type ConsentCode = (typeof CONSENT_CODES)[number];

export type ConsentWording = {
  /** Recorded on every consent row. */
  version: string;
  /** Locale keys (dot paths in common.json) that make up the wording, in order. */
  keys: readonly string[];
};

/**
 * Only codes with registered wording can be recorded: without it we cannot
 * prove what she agreed to. C2–C6 are added here as each screen is wired.
 */
export const CONSENT_WORDING: Partial<Record<ConsentCode, ConsentWording>> = {
  /** C1, taking part: the /consent screen. */
  C1: {
    version: "C1-2026-12-14",
    keys: [
      "v4.consent.title",
      "v4.consent.body",
      "v4.consent.fact1",
      "v4.consent.fact2",
      "v4.consent.fact3",
      "v4.consent.fact4",
      "v4.consent.age",
      "v4.consent.agree",
    ],
  },
  /**
   * C2, save my answers and results in my account: the tick on /join/account
   * (TP21). After the paywall the wording is English or Afrikaans only.
   */
  C2: {
    version: "C2-2026-11-30",
    keys: ["join.account.title", "join.account.tick"],
  },
  /** C3, share my summary with my Mandi doctor: /join/share (TP30). */
  C3: {
    version: "C3-2026-11-30",
    keys: [
      "join.share.title",
      "join.share.line",
      "join.share.whatLead",
      "join.share.whatRest",
      "join.share.whoLead",
      "join.share.whoRest",
      "join.share.changeLead",
      "join.share.changeRest",
      "join.share.choiceLead",
      "join.share.choiceRest",
      "join.share.tick",
    ],
  },
  /**
   * C4, voice recording: the tick on /my-journey/doctor/recording (TP39).
   * DRAFT wording from board 7 and the earlier recording page, waiting for the
   * legal adviser (D03, D09, D16). Once they sign off it is frozen: any change
   * to these strings needs a new version.
   */
  C4: {
    version: "C4-2026-12-04-draft",
    keys: [
      "member.doctor.recording.title",
      "member.doctor.recording.voiceOnly",
      "member.doctor.recording.helps",
      "member.doctor.recording.notes",
      "member.doctor.recording.pilot",
      "member.doctor.recording.tick",
    ],
  },
  /**
   * C5, follow-up contact: /join/follow-up (TP35). The row also carries the
   * channels she ticked (email, whatsapp). Never phone calls.
   */
  C5: {
    version: "C5-2026-11-30",
    keys: [
      "join.followUp.title",
      "join.followUp.body",
      "join.followUp.tickCheckIns",
      "join.followUp.tickWhatsApp",
      "join.followUp.whatsappNote",
    ],
  },
  /**
   * C6, email me my results: the "Email me my results" form on /roadmap. Both
   * ticks are required: research use of her answers without her name, and
   * email about her results, joining and what's new (the board's words).
   * Earlier C6-2026-11-30 and -30b (drafted copy) were never on staging. Her address goes to the outbox only, never into this row.
   */
  C6: {
    version: "C6-2026-11-30c",
    keys: [
      "roadmap.emailTitle",
      "roadmap.emailBody",
      "roadmap.emailForm.tickResearch",
      "roadmap.emailForm.tickHear",
    ],
  },
};

export const CONSENT_LANGUAGES = ["en", "zu", "xh", "af"] as const;
export type ConsentLanguage = (typeof CONSENT_LANGUAGES)[number];

export function isConsentCode(value: unknown): value is ConsentCode {
  return typeof value === "string" && (CONSENT_CODES as readonly string[]).includes(value);
}

export function consentLanguage(value: string | null | undefined): ConsentLanguage {
  return (CONSENT_LANGUAGES as readonly string[]).includes(value ?? "")
    ? (value as ConsentLanguage)
    : "en";
}

export function wordingFor(code: ConsentCode): ConsentWording {
  const wording = CONSENT_WORDING[code];
  if (!wording) throw new Error(`no registered wording for consent ${code}`);
  return wording;
}

/** Reads one dot-path key from a locale tree; empty string when missing. */
function lookup(tree: unknown, key: string): string {
  let node: unknown = tree;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return "";
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : "";
}

/**
 * The exact text she saw for a code, joined in a fixed order. Missing keys
 * fall back to English, matching what i18next renders.
 */
export function wordingText(
  wording: ConsentWording,
  locale: unknown,
  fallback: unknown,
): string {
  return wording.keys
    .map((key) => `${key}=${lookup(locale, key) || lookup(fallback, key)}`)
    .join("\n");
}
