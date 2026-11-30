/** Data access — web.job_runs (service role only). */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { JobRunResult } from "@/lib/types/database";

export async function startJobRun(db: Db, job: string): Promise<number> {
  const row = await one<{ id: number }>(
    db,
    `insert into web.job_runs (job) values ($1) returning id`,
    [job],
  );
  if (!row) throw new Error("job_runs insert returned nothing");
  return row.id;
}

export async function finishJobRun(
  db: Db,
  id: number,
  result: Exclude<JobRunResult, "running">,
  detail: Record<string, unknown>,
): Promise<void> {
  await run(
    db,
    `update web.job_runs set result = $2, detail = $3, finished_at = now() where id = $1`,
    [id, result, detail],
  );
}
