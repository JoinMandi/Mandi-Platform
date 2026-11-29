/** Data access — care.consent_records (append-only ledger). */
import { randomUUID } from "node:crypto";
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { ConsentCode } from "@/lib/domain/consent";

export type NewConsentRecord = {
  consent_code: ConsentCode;
  action: "granted" | "withdrawn";
  wording_version: string;
  wording_hash: string;
  language_code: string;
  user_id: string | null;
  run_id: string | null;
  visitor_id: string | null;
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
        user_id, run_id, visitor_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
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
