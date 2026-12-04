/** Data access — care.consent_records (append-only ledger). */
import { randomUUID } from "node:crypto";
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import type { ConsentCode } from "@/lib/domain/consent";
import type { ContactChannel } from "@/lib/domain/joining";

export type NewConsentRecord = {
  consent_code: ConsentCode;
  action: "granted" | "withdrawn";
  wording_version: string;
  wording_hash: string;
  language_code: string;
  user_id: string | null;
  run_id: string | null;
  visitor_id: string | null;
  /** C5 only. */
  channels?: ContactChannel[] | null;
};

/**
 * Appends one consent row and returns its id. The id is made here, not with
 * `returning`: RETURNING applies the SELECT policy, which an anonymous caller
 * does not pass for her own row.
 */
export async function insertConsentRecord(
  db: Db,
  record: NewConsentRecord,
): Promise<string> {
  const id = randomUUID();
  await run(
    db,
    `insert into care.consent_records
       (id, consent_code, action, wording_version, wording_hash, language_code,
        user_id, run_id, visitor_id, channels)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      record.consent_code,
      record.action,
      record.wording_version,
      record.wording_hash,
      record.language_code,
      record.user_id,
      record.run_id,
      record.visitor_id,
      record.channels ?? null,
    ],
  );
  return id;
}

/**
 * True when the visitor's latest row for `code` is a grant (not withdrawn).
 * The app role cannot read anonymous consent rows, so call this with the
 * service client.
 */
export async function visitorHasConsent(
  db: Db,
  visitorId: string,
  code: ConsentCode,
): Promise<boolean> {
  const row = await one<{ action: string }>(
    db,
    `select action from care.consent_records
     where visitor_id = $1 and consent_code = $2
     order by recorded_at desc, id desc
     limit 1`,
    [visitorId, code],
  );
  return row?.action === "granted";
}

/**
 * The language of her latest `code` row when it is a grant, or null when she
 * has none or withdrew it (service client).
 */
export async function visitorConsentLanguage(
  db: Db,
  visitorId: string,
  code: ConsentCode,
): Promise<{ granted: boolean; language: string | null }> {
  const row = await one<{ action: string; language_code: string | null }>(
    db,
    `select action, language_code from care.consent_records
     where visitor_id = $1 and consent_code = $2
     order by recorded_at desc, id desc
     limit 1`,
    [visitorId, code],
  );
  return { granted: row?.action === "granted", language: row?.language_code ?? null };
}

/**
 * How many `code` grants a visitor has made since `since` (service client).
 * C6 is written once per results email, so this caps how often she can ask.
 */
export async function countVisitorConsentsSince(
  db: Db,
  visitorId: string,
  code: ConsentCode,
  since: Date,
): Promise<number> {
  const row = await one<{ n: string }>(
    db,
    `select count(*) as n from care.consent_records
     where visitor_id = $1 and consent_code = $2 and action = 'granted' and recorded_at >= $3`,
    [visitorId, code, since.toISOString()],
  );
  return Number(row?.n ?? 0);
}

/**
 * Every consent row of hers: given on her account, or by her visitor before
 * she had one (C1 and C6 are written before the account exists). Service
 * client: the app role cannot read rows without her user id.
 */
export function consentEventsForMember(
  db: Db,
  userId: string,
  visitorId: string | null,
): Promise<{ consent_code: ConsentCode; action: "granted" | "withdrawn"; recorded_at: string; channels: ContactChannel[] | null }[]> {
  return all(
    db,
    `select consent_code, action, recorded_at, channels from care.consent_records
      where user_id = $1 or ($2::uuid is not null and visitor_id = $2::uuid)
      order by recorded_at, id`,
    [userId, visitorId],
  );
}
