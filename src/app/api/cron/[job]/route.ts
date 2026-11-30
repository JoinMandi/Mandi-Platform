import { NextResponse } from "next/server";
import { bearerMatches, getCronSecret } from "@/server/integrations/cron-secret";
import { findJob } from "@/server/jobs/registry";
import { runJob } from "@/server/jobs/run";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Scheduled jobs. Called by the scheduler's Lambda (infra/jobs.tf) with
 * `Authorization: Bearer <cron secret>`. The secret is checked before the job
 * name, so an unauthorised caller learns nothing about which jobs exist.
 */
export async function POST(req: Request, { params }: { params: { job: string } }) {
  let secret: string;
  try {
    secret = await getCronSecret();
  } catch (err) {
    console.error("cron secret unavailable", err instanceof Error ? err.name : err);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
  if (!bearerMatches(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401, headers: NO_STORE });
  }

  const job = findJob(params.job);
  if (!job) return NextResponse.json({ error: "unknown job" }, { status: 404, headers: NO_STORE });

  const outcome = await runJob(params.job, job);
  return NextResponse.json(
    { job: params.job, ...outcome },
    { status: outcome.ok ? 200 : 500, headers: NO_STORE },
  );
}
