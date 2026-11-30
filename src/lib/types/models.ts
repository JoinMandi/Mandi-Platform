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
  at: string;
};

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

export type AdminChecks = {
  consents: ConsentCheckRow[];
  runs: RunCheckRow[];
  journey: JourneyCheckRow[];
  outbox: OutboxCheckRow[];
  jobRuns: JobRunCheckRow[];
};
