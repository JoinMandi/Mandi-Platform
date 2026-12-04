/** Data access — web.questionnaire_runs and web.questionnaire_items. */
import { createHash, randomUUID } from "node:crypto";
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import type { QuestionnaireRunRow } from "@/lib/types/database";
import type { Source } from "@/lib/domain/source";

type RunRef = Pick<QuestionnaireRunRow, "id" | "status" | "visitor_id">;

/**
 * What the database keeps for her resume token: its SHA-256, never the token.
 * Every lookup hashes the token she sends and compares hashes.
 */
export function resumeTokenHash(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export async function insertRun(
  db: Db,
  run_: {
    token: string;
    user_id: string | null;
    version_id: string;
    visitor_id: string | null;
    source: Source | null;
  },
): Promise<string> {
  const id = randomUUID();
  await run(
    db,
    `insert into web.questionnaire_runs
       (id, user_id, version_id, resume_token_hash, visitor_id, source)
     values ($1,$2,$3,$4,$5,$6)`,
    [id, run_.user_id, run_.version_id, resumeTokenHash(run_.token), run_.visitor_id, run_.source],
  );
  return id;
}

export async function findRunByToken(db: Db, token: string): Promise<RunRef | null> {
  return one<RunRef>(
    db,
    `select id, status, visitor_id from web.questionnaire_runs where resume_token_hash = $1`,
    [resumeTokenHash(token)],
  );
}

export async function upsertRunItem(
  db: Db,
  runId: string,
  questionKey: string,
  answer: unknown,
): Promise<void> {
  await run(
    db,
    `insert into web.questionnaire_items (run_id, question_key, answer)
     values ($1,$2,$3::jsonb)
     on conflict (run_id, question_key) do update set
       answer = excluded.answer,
       answered_at = now()`,
    // answer is jsonb: send it as JSON text, or a text answer ("still-regular")
    // and a multi-select array are refused and the sync queue stops there.
    [runId, questionKey, JSON.stringify(answer)],
  );
}

export async function listRunItems(
  db: Db,
  runId: string,
): Promise<{ question_key: string; answer: unknown }[]> {
  return all<{ question_key: string; answer: unknown }>(
    db,
    `select question_key, answer from web.questionnaire_items where run_id = $1`,
    [runId],
  );
}

export async function submitRunByToken(db: Db, token: string): Promise<number> {
  return run(
    db,
    `update web.questionnaire_runs
     set status = 'submitted', submitted_at = now()
     where resume_token_hash = $1 and status = 'in_progress'`,
    [resumeTokenHash(token)],
  );
}

/**
 * Gives her account the runs her visitor started before she had one. Runs
 * that already belong to an account are left alone. Returns how many moved.
 */
export async function claimVisitorRuns(db: Db, visitorId: string, userId: string): Promise<number> {
  const rows = await all<{ id: string }>(
    db,
    `update web.questionnaire_runs set user_id = $2
      where visitor_id = $1 and user_id is null
      returning id`,
    [visitorId, userId],
  );
  return rows.length;
}

/**
 * Her submitted runs with their answers, oldest first (`withUser`: RLS shows
 * her own runs and items only). Answers are keyed by question key as stored
 * ("29", or "q29" in older rows); the caller sanitises them.
 */
export function submittedRunsForUser(
  db: Db,
  userId: string,
): Promise<{ id: string; submitted_at: string; answers: Record<string, unknown> }[]> {
  return all(
    db,
    `select r.id, r.submitted_at,
            coalesce(jsonb_object_agg(i.question_key, i.answer) filter (where i.id is not null), '{}'::jsonb) as answers
       from web.questionnaire_runs r
       left join web.questionnaire_items i on i.run_id = r.id
      where r.user_id = $1 and r.status = 'submitted' and r.submitted_at is not null
      group by r.id, r.submitted_at
      order by r.submitted_at, r.id`,
    [userId],
  );
}
