/**
 * App-facing domain models / DTOs — composed shapes the presentation layer
 * consumes. Built from the raw row types in `database.ts`. Keep view-specific
 * composition here so pages never assemble nested DB shapes themselves.
 */

/** What the v4 consent action reports back to the consent screen. */
export type ConsentResult = { ok: true; sessionId: string | null } | { ok: false };

/*
 * /admin/checks: a read-only look at the latest pilot rows. Ids are cut to
 * their first 8 characters in SQL, so a full id never leaves the database.
 * No answers, scores, emails or visitor ids.
 */

export type ConsentCheckRow = {
  id: string;
  code: string;
  wording_version: string;
  language: string | null;
  has_visitor: boolean;
  has_user: boolean;
  /** C5 only: email, whatsapp. */
  channels: string[] | null;
  at: string;
};

export type RunCheckRow = {
  id: string;
  source: string | null;
  status: string;
  has_visitor: boolean;
  at: string;
};

export type JourneyCheckRow = {
  id: string;
  step: string;
  from_step: string | null;
  price_group: string;
  /** "Not now" reason code (price, has_doctor, try_own, not_sure_help, cant_afford_fee, other), else null. */
  reason: string | null;
  at: string;
};

/** "Email me my results": `ok` means C6 is stored and the email is queued. */
export type ResultsEmailResult =
  | { ok: true }
  | { ok: false; error: "ticks" | "email" | "answers" | "visitor" | "limit" | "failed" };

export type OutboxCheckRow = {
  template: string;
  status: string;
  at: string;
};

export type JobRunCheckRow = {
  job: string;
  result: string;
  at: string;
};

/** /admin/checks: the payment webhook inbox, without reference or visitor. */
export type PaymentInboxCheckRow = {
  provider: string;
  type: string;
  processed: boolean;
  at: string;
};

export type AdminChecks = {
  consents: ConsentCheckRow[];
  runs: RunCheckRow[];
  journey: JourneyCheckRow[];
  outbox: OutboxCheckRow[];
  jobRuns: JobRunCheckRow[];
  paymentInbox: PaymentInboxCheckRow[];
};

/** /admin/checks email preview: one template rendered with sample fields. */
export type EmailPreview = {
  template: string;
  /** The language asked for, and the one it is written in. */
  lang: string;
  written: string;
  /** written | machine-drafted | english-only | fallback */
  status: string;
  from: string;
  replyTo: string;
  /** Where the test button can send: dev@, and EMAIL_TEST_TO if set. */
  testTo: { dev: string; extra: string | null };
  subject: string;
  preheader: string;
  html: string;
  text: string;
};
