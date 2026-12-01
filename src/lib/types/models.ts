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

/** /admin/matching (TP66): one woman waiting. Pilot ID only: never her name, email, phone, score or answers. */
export type MatchingQueueItem = {
  pilotId: string;
  /** "16 Dec 21:14", SAST. */
  paid: string;
  hoursWaiting: number;
  overWarn: boolean;
  language: string;
  /** We don't ask her province: "Not asked". */
  province: string;
  /** "R99" or "R149". */
  group: string;
};

/** /admin/matching: one published doctor to choose. */
export type MatchingDoctorItem = {
  id: string;
  name: string;
  /** "Eng, Afr". */
  languages: string;
  /** Town, or null if not set. */
  based: string | null;
  active: number;
  /** What the profile still needs before "Meet your doctor" can name them. */
  gaps: string[];
};

export type MatchingView = {
  queue: MatchingQueueItem[];
  doctors: MatchingDoctorItem[];
  waiting: number;
  over24h: number;
};

export type MatchResult =
  | { ok: true; pilotId: string; doctorName: string; emailQueued: boolean }
  | { ok: false; error: "notInQueue" | "doctor" | "doctorProfile" | "noEmail" | "unavailable" };

/** /admin/funnel (TP70): one bar or table row, already through the fewer-than-5 rule. */
export type FunnelBar = { label: string; value: string; share: number };

export type FunnelView = {
  week: string;
  title: string;
  previousWeek: string;
  nextWeek: string | null;
  progress: { value: string; share: number };
  kpis: Array<{ label: string; value: string }>;
  bySource: FunnelBar[];
  byLanguage: FunnelBar[];
  paywallByGroup: FunnelBar[];
  /** Rows See a doctor, Daily diary, Menopause 101; columns R99, R149. */
  mattered: Array<{ label: string; r99: string; r149: string }>;
  h1: {
    rows: Array<{ week: string; group: string; saw: string; paid: string; h1: string; closed: boolean; window: string }>;
    total: { saw: string; paid: string; h1: string } | null;
  };
};
