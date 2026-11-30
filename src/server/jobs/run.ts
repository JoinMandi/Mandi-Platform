/** Runs one job and records it in web.job_runs (started, then ok or error). */
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import { finishJobRun, startJobRun } from "@/server/data/job-runs";
import type { Job, JobDetail } from "@/server/jobs/registry";

export type JobOutcome = { ok: true; detail: JobDetail } | { ok: false; error: string };

export async function runJob(
  name: string,
  job: Job,
  service: <T>(fn: (db: Db) => Promise<T>) => Promise<T> = withService,
): Promise<JobOutcome> {
  const id = await service((db) => startJobRun(db, name));
  try {
    const detail = await job.run();
    await service((db) => finishJobRun(db, id, "ok", detail));
    return { ok: true, detail };
  } catch (err) {
    // The error's class only: a message could carry data.
    const error = err instanceof Error ? err.name : "Error";
    console.error(`job ${name} failed`, err instanceof Error ? err.name : err);
    await service((db) => finishJobRun(db, id, "error", { error })).catch(() => {});
    return { ok: false, error };
  }
}
