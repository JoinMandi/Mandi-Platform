#!/usr/bin/env node
/**
 * Staging check 6.4 only: moves one TEST member's journey back in time, so
 * the match-overdue job sees a payment older than 48 hours.
 *
 * research.journey_events refuses updates (journey_events_no_update), so this
 * runs as the table owner, turns that trigger off inside one transaction,
 * shifts every event of that woman by the same number of hours (order kept),
 * marks each shifted event's meta with `backdated_hours`, and turns the
 * trigger back on before committing. Nothing else is touched.
 *
 *   docker run --rm --network host --env-file /opt/mandi/migrate.env \
 *     -e PGSSLMODE=require <ecr>:<tag>-migrator \
 *     node db/backdate-payment.mjs P-0003 49 --staging-test
 *
 * Prints the pilot ID and counts only.
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

const [pilotArg, hoursArg, flag] = process.argv.slice(2);
const pilot = /^P-(\d{4})$/.exec(pilotArg ?? "");
const hours = Number(hoursArg);

if (!pilot || !Number.isInteger(hours) || hours < 49 || hours > 96 || flag !== "--staging-test") {
  console.error("usage: node db/backdate-payment.mjs P-0003 <49..96> --staging-test");
  console.error("Staging test members only: it rewrites one woman's journey times.");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set (the owner connection, as in migrate.env)");
  process.exit(1);
}

const caPath = path.resolve("certs/global-bundle.pem");
const ssl =
  process.env.DATABASE_SSL === "false"
    ? false
    : fs.existsSync(caPath)
      ? { ca: fs.readFileSync(caPath, "utf8"), rejectUnauthorized: true }
      : undefined;

const client = new Client({ connectionString, ssl });
await client.connect();
try {
  await client.query("begin");
  const found = await client.query(
    `select v.visitor_id,
            (select step from research.journey_events e where e.visitor_id = v.visitor_id
              order by occurred_at desc, id desc limit 1) as step
       from research.visitors v where v.pilot_number = $1`,
    [Number(pilot[1])],
  );
  if (found.rowCount !== 1) throw new Error(`${pilotArg} not found`);
  if (found.rows[0].step !== "paid") throw new Error(`${pilotArg} is not waiting at paid`);

  await client.query("alter table research.journey_events disable trigger journey_events_no_update");
  const moved = await client.query(
    `update research.journey_events
        set occurred_at = occurred_at - make_interval(hours => $2),
            meta = meta || jsonb_build_object('backdated_hours', $2::int)
      where visitor_id = $1`,
    [found.rows[0].visitor_id, hours],
  );
  await client.query("alter table research.journey_events enable trigger journey_events_no_update");
  await client.query("commit");
  console.log(`${pilotArg}: ${moved.rowCount} journey events moved back ${hours} hours`);
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error(`refused: ${error instanceof Error ? error.message : "error"}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
