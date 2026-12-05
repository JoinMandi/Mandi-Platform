#!/usr/bin/env node
/**
 * One-off staging reset: removes every test person from the STAGING database,
 * keeping one superadmin (KEEP_EMAIL) and everything that isn't about a person.
 * Never production. See README, "Staging reset".
 *
 * Runs in the migrator image with the owner connection (migrate.env), like
 * seed-staff.sh:
 *
 *   docker run --rm --network host --env-file /opt/mandi/migrate.env \
 *     -e PGSSLMODE=require -e KEEP_EMAIL=dev@joinmandi.com \
 *     "$IMAGE-migrator" node scripts/staging-reset.mjs            # dry run
 *   ... node scripts/staging-reset.mjs --confirm "reset staging"   # for real
 *
 * Why the owner and not the service role: the service role (no BYPASSRLS on
 * RDS) has no RLS policy on care.sessions, web.roadmap_feedback or
 * care.consultations, so its deletes there would silently remove nothing; it
 * cannot delete care.consent_records (append-only trigger) or reset
 * research.pilot_no_seq (no UPDATE grant). Widening those in a migration would
 * weaken production. The owner does all of it inside one transaction and puts
 * the append-only trigger back before commit.
 *
 * Refuses unless:
 *   - DATABASE_URL points at the staging RDS instance (mandi-staging.*), database mandi;
 *   - KEEP_EMAIL is set, exists once in web.users with role superadmin, and
 *     exists in the Cognito pool (COGNITO_USER_POOL_ID), enabled, with the same
 *     sub, in the superadmin group.
 * Without --confirm "reset staging" it is a dry run: per table, how many rows it
 * would delete and keep. Output is counts and the kept account's role only:
 * never an email, a name or health data.
 *
 * Local test only: STAGING_RESET_LOCAL_TEST=1 also accepts a localhost
 * database and skips the Cognito check (it says so). It never accepts a
 * remote host.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const CONFIRM_PHRASE = "reset staging";

// ── What goes, what stays ─────────────────────────────────────────
//
// `wipe`: every row goes. These hold a person's data, keyed by user, visitor,
// session or address. KEEP_EMAIL's own rows in them go too: she keeps her
// account and role, not her test runs.
export const WIPE_TABLES = [
  // Pseudonymous research (v4)
  "research.journey_events",
  "research.visitors",
  "research.participants",
  // Questionnaire
  "web.questionnaire_items",
  "web.questionnaire_runs",
  "care.questionnaire_responses",
  "care.checkins",
  // Consent and POPIA requests
  "care.consent_records",
  "care.data_requests",
  // Member area
  "care.diary_entries",
  "care.symptom_logs",
  "web.lesson_progress",
  "web.member_contact",
  "web.member_subscriptions",
  // Care
  "care.consultations",
  "care.clinical_screenings",
  // Payments, alerts, email
  "web.payment_webhook_inbox",
  "web.pilot_alerts",
  "web.email_attachments",
  "web.email_outbox",
  // Accounts, sessions, analytics
  "web.password_reset_uses",
  "care.sessions",
  "web.engagement_events",
  "web.roadmap_feedback",
];

// Deleted in this order (children first) so every count is this script's own,
// not a cascade's. web.users last but one: everything except KEEP_EMAIL.
export const DELETE_ORDER = [
  "web.email_attachments",
  "web.email_outbox",
  "research.journey_events",
  "research.visitors",
  "research.participants",
  "web.questionnaire_items",
  "web.questionnaire_runs",
  "care.checkins",
  "care.questionnaire_responses",
  "web.roadmap_feedback",
  "care.sessions",
  "care.consent_records",
  "care.data_requests",
  "care.diary_entries",
  "care.symptom_logs",
  "web.lesson_progress",
  "web.member_contact",
  "web.member_subscriptions",
  "care.consultations",
  "care.clinical_screenings",
  "web.payment_webhook_inbox",
  "web.pilot_alerts",
  "web.password_reset_uses",
  "web.engagement_events",
];

// Kept whole. Counted before and after: the reset fails if any changes
// (web.admin_audit_log gains exactly the one "staging reset" row).
export const KEEP_TABLES = [
  "web.doctor_profiles",
  "web.exhibition_signups",
  "web.content",
  "web.content_translations",
  "web.events",
  "web.event_translations",
  "web.stories",
  "web.questionnaire_versions",
  "web.languages",
  "web.clinic_directory",
  "web.job_runs",
  "web.admin_audit_log",
  "care.audit_events",
  "care.popia_deletion_log",
];

// Kept rows whose link to a deleted account is set to null by the existing
// foreign keys (on delete set null). Counted so the dry run says so.
export const UNLINKED = [
  { label: "web.stories (user_id set to null)", table: "web.stories", column: "user_id" },
  { label: "web.stories (session_id set to null)", table: "web.stories", column: "session_id", sessions: true },
  { label: "care.popia_deletion_log (deleted_by set to null)", table: "care.popia_deletion_log", column: "deleted_by" },
];

// Every table in web, care and research must be in exactly one list, so a
// table added by a later migration can't be skipped silently.
export function unlistedTables(existing) {
  const known = new Set([...WIPE_TABLES, ...KEEP_TABLES, "web.users"]);
  return existing.filter((t) => !known.has(t)).sort();
}

// ── Guards ────────────────────────────────────────────────────────

/** "reset staging" when --confirm carries the phrase; null for a dry run; throws on anything else. */
export function parseConfirm(argv) {
  const i = argv.findIndex((a) => a === "--confirm" || a.startsWith("--confirm="));
  if (i === -1) {
    const stray = argv.filter((a) => a.startsWith("-"));
    if (stray.length > 0) throw new RefusedError(`unknown option ${stray[0]}`);
    return null;
  }
  const value = argv[i].startsWith("--confirm=") ? argv[i].slice("--confirm=".length) : argv[i + 1];
  if (value !== CONFIRM_PHRASE) {
    throw new RefusedError(`--confirm must be exactly "${CONFIRM_PHRASE}"`);
  }
  return CONFIRM_PHRASE;
}

export function parseKeepEmail(value) {
  const email = (value ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RefusedError("KEEP_EMAIL is required (the one superadmin to keep)");
  }
  return email;
}

const STAGING_HOST = /^mandi-staging\.[a-z0-9]+\.af-south-1\.rds\.amazonaws\.com$/;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/;

/**
 * Where DATABASE_URL points. "staging" for the staging RDS instance's mandi
 * database; "local" for localhost when STAGING_RESET_LOCAL_TEST=1; throws
 * otherwise (production, any other host, a missing URL).
 *
 * @param {string | undefined} url
 * @param {Record<string, string | undefined>} [env]
 */
export function checkTarget(url, env = process.env) {
  if (!url) throw new RefusedError("DATABASE_URL is required (the owner URL from migrate.env)");
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new RefusedError("DATABASE_URL is not a valid URL");
  }
  const host = parsed.hostname.toLowerCase();
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (STAGING_HOST.test(host)) {
    if (database !== "mandi") throw new RefusedError("not the staging database (expected database mandi)");
    return "staging";
  }
  if (LOCAL_HOST.test(host) && env.STAGING_RESET_LOCAL_TEST === "1") return "local";
  throw new RefusedError("DATABASE_URL is not the staging database (host must be mandi-staging.*.rds.amazonaws.com)");
}

export class RefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = "RefusedError";
  }
}

/** The kept account in web.users: exactly one row, superadmin. */
export async function findKeepAccount(db, email) {
  const { rows } = await db.query(
    `select id, role from web.users where lower(email) = lower($1)`,
    [email],
  );
  if (rows.length === 0) throw new RefusedError("KEEP_EMAIL has no account in web.users");
  if (rows.length > 1) throw new RefusedError("KEEP_EMAIL matches more than one web.users row");
  const [row] = rows;
  if (row.role !== "superadmin") {
    throw new RefusedError(`KEEP_EMAIL's role is ${row.role}, not superadmin`);
  }
  return { id: row.id, role: row.role };
}

/**
 * The kept account in Cognito: exists, enabled, same sub as web.users, in the
 * superadmin group. `cognito` is { getUser(email), groupsOf(email) }.
 */
export async function checkKeepInCognito(cognito, email, userId) {
  let user;
  try {
    user = await cognito.getUser(email);
  } catch (error) {
    if (error?.name === "UserNotFoundException") {
      throw new RefusedError("KEEP_EMAIL does not exist in the Cognito user pool");
    }
    throw error;
  }
  if (user.enabled === false) throw new RefusedError("KEEP_EMAIL is disabled in Cognito");
  if (user.sub !== userId) {
    throw new RefusedError("KEEP_EMAIL's Cognito sub does not match its web.users id");
  }
  const groups = await cognito.groupsOf(email);
  if (!groups.includes("superadmin")) {
    throw new RefusedError("KEEP_EMAIL is not in the Cognito superadmin group");
  }
}

async function cognitoFromEnv(env) {
  const poolId = env.COGNITO_USER_POOL_ID;
  if (!poolId) throw new RefusedError("COGNITO_USER_POOL_ID is required (to check KEEP_EMAIL in Cognito)");
  const sdk = await import("@aws-sdk/client-cognito-identity-provider");
  const client = new sdk.CognitoIdentityProviderClient({ region: env.COGNITO_REGION ?? "af-south-1" });
  return {
    async getUser(email) {
      const out = await client.send(new sdk.AdminGetUserCommand({ UserPoolId: poolId, Username: email }));
      return {
        enabled: out.Enabled,
        sub: out.UserAttributes?.find((a) => a.Name === "sub")?.Value ?? null,
      };
    },
    async groupsOf(email) {
      const out = await client.send(new sdk.AdminListUserGroupsCommand({ UserPoolId: poolId, Username: email }));
      return (out.Groups ?? []).map((g) => g.GroupName);
    },
  };
}

// ── Counting ──────────────────────────────────────────────────────

async function countOf(db, table, where = "true", params = []) {
  const { rows } = await db.query(`select count(*)::int as n from ${table} where ${where}`, params);
  return rows[0].n;
}

async function existingTables(db) {
  const { rows } = await db.query(
    // pg_tables, not information_schema: the latter hides tables this role has no grant on.
    `select schemaname || '.' || tablename as t
       from pg_catalog.pg_tables
      where schemaname in ('web','care','research')`,
  );
  return rows.map((r) => r.t);
}

/** Per table: rows to delete and rows to keep. Counts only. */
export async function plan(db, keepId) {
  const rows = [];
  const usersDelete = await countOf(db, "web.users", "id <> $1", [keepId]);
  rows.push({ table: "web.users", delete: usersDelete, keep: (await countOf(db, "web.users")) - usersDelete });
  for (const table of WIPE_TABLES) rows.push({ table, delete: await countOf(db, table), keep: 0 });
  for (const table of KEEP_TABLES) rows.push({ table, delete: 0, keep: await countOf(db, table) });

  const unlinked = [];
  for (const u of UNLINKED) {
    const n = u.sessions
      ? await countOf(db, u.table, `${u.column} is not null`)
      : await countOf(db, u.table, `${u.column} is not null and ${u.column} <> $1`, [keepId]);
    unlinked.push({ label: u.label, rows: n });
  }
  const { rows: seq } = await db.query(`select last_value, is_called from research.pilot_no_seq`);
  const nextPilot = seq[0].is_called ? Number(seq[0].last_value) + 1 : Number(seq[0].last_value);
  return { rows, unlinked, nextPilot };
}

export function pilotId(n) {
  return `P-${String(n).padStart(4, "0")}`;
}

function printPlan(log, { rows, unlinked, nextPilot }, heading) {
  log(heading);
  const width = Math.max(...rows.map((r) => r.table.length));
  log(`  ${"table".padEnd(width)}  ${"delete".padStart(7)}  ${"keep".padStart(7)}`);
  for (const r of rows) {
    log(`  ${r.table.padEnd(width)}  ${String(r.delete).padStart(7)}  ${String(r.keep).padStart(7)}`);
  }
  const total = rows.reduce((s, r) => s + r.delete, 0);
  log(`  ${"total".padEnd(width)}  ${String(total).padStart(7)}`);
  log("Kept rows unlinked from a deleted account or session:");
  for (const u of unlinked) log(`  ${u.label}: ${u.rows}`);
  log(`Next pilot ID: now ${pilotId(nextPilot)}, after the reset P-0001`);
}

// ── The reset ─────────────────────────────────────────────────────

/** Deletes, resets the pilot sequence, writes the audit row. Inside the caller's transaction. */
export async function reset(db, keepId, before) {
  await db.query(`set local lock_timeout = '10s'`);
  const deleted = {};

  for (const table of DELETE_ORDER) {
    if (table === "care.consent_records") {
      // Append-only for the app; the owner lifts it for this transaction only.
      await db.query(`alter table care.consent_records disable trigger consent_records_append_only`);
      deleted[table] = (await db.query(`delete from care.consent_records`)).rowCount;
      await db.query(`alter table care.consent_records enable trigger consent_records_append_only`);
    } else {
      deleted[table] = (await db.query(`delete from ${table}`)).rowCount;
    }
  }
  deleted["web.users"] = (await db.query(`delete from web.users where id <> $1`, [keepId])).rowCount;

  await db.query(`alter sequence research.pilot_no_seq restart with 1`);

  // Check before commit: anything off and the whole reset rolls back.
  const after = await plan(db, keepId);
  const problems = [];
  for (const r of after.rows) {
    const was = before.rows.find((b) => b.table === r.table);
    if (r.delete !== 0) problems.push(`${r.table} still has ${r.delete} rows to delete`);
    if (r.keep !== was.keep) problems.push(`${r.table} kept ${r.keep}, expected ${was.keep}`);
  }
  for (const r of before.rows) {
    const done = r.table === "web.users" ? deleted["web.users"] : deleted[r.table] ?? 0;
    if (r.delete !== done) problems.push(`${r.table} deleted ${done}, expected ${r.delete}`);
  }
  const role = (await db.query(`select role from web.users where id = $1`, [keepId])).rows[0]?.role;
  if (role !== "superadmin") problems.push("the kept account is no longer superadmin");
  const trig = await db.query(
    `select tgenabled from pg_trigger where tgname = 'consent_records_append_only'`,
  );
  if (trig.rows[0]?.tgenabled !== "O") problems.push("consent_records append-only trigger is not back on");
  if (after.nextPilot !== 1) problems.push(`next pilot ID is ${pilotId(after.nextPilot)}`);
  if (problems.length > 0) {
    throw new Error(`reset check failed, rolled back:\n  ${problems.join("\n  ")}`);
  }

  const counts = Object.fromEntries(before.rows.filter((r) => r.delete > 0).map((r) => [r.table, r.delete]));
  await db.query(
    `insert into web.admin_audit_log (action, actor_id, actor_email, target_id, meta)
     values ('staging_reset', $1, null, null, $2)`,
    [keepId, { note: "staging reset", deleted: counts, kept_account_role: role, next_pilot_id: "P-0001" }],
  );
  return { deleted, after };
}

// ── Main ──────────────────────────────────────────────────────────

function ssl(url, env) {
  if (env.DATABASE_SSL === "false" || /localhost|127\.0\.0\.1/.test(url)) return undefined;
  const caPath = env.PGSSLROOTCERT ?? path.join(process.cwd(), "certs", "global-bundle.pem");
  return { ca: fs.readFileSync(caPath, "utf8"), rejectUnauthorized: true };
}

/**
 * @param {{
 *   argv?: string[],
 *   env?: Record<string, string | undefined>,
 *   log?: (line: string) => void,
 *   cognito?: { getUser(email: string): Promise<{ enabled?: boolean, sub: string | null }>, groupsOf(email: string): Promise<string[]> },
 * }} [options]
 */
export async function main({ argv = process.argv.slice(2), env = process.env, log = console.log, cognito } = {}) {
  const confirm = parseConfirm(argv);
  const target = checkTarget(env.DATABASE_URL, env);
  const email = parseKeepEmail(env.KEEP_EMAIL);

  const { Client } = await import("pg");
  const db = new Client({ connectionString: env.DATABASE_URL, ssl: ssl(env.DATABASE_URL, env), application_name: "mandi-staging-reset" });
  await db.connect();
  try {
    const missed = unlistedTables(await existingTables(db));
    if (missed.length > 0) {
      throw new RefusedError(`tables not covered by this script (add each to WIPE_TABLES or KEEP_TABLES): ${missed.join(", ")}`);
    }

    const keep = await findKeepAccount(db, email);
    if (target === "staging") {
      await checkKeepInCognito(cognito ?? (await cognitoFromEnv(env)), email, keep.id);
      log(`KEEP_EMAIL: in web.users and Cognito, role ${keep.role}`);
    } else {
      log(`KEEP_EMAIL: in web.users, role ${keep.role} (local test: Cognito check skipped)`);
    }
    // Her Cognito sub, for staging-reset-cognito.ps1 -KeepUserId. An opaque id, not an email.
    log(`KEEP_EMAIL web.users id: ${keep.id}`);

    if (!confirm) {
      await db.query("begin transaction read only");
      try {
        printPlan(log, await plan(db, keep.id), `DRY RUN (${target}): nothing deleted.`);
      } finally {
        await db.query("rollback");
      }
      log(`To delete, run again with --confirm "${CONFIRM_PHRASE}".`);
      return { mode: "dry-run" };
    }

    await db.query("begin");
    try {
      const before = await plan(db, keep.id);
      printPlan(log, before, `RESET (${target}):`);
      await reset(db, keep.id, before);
      await db.query("commit");
    } catch (error) {
      await db.query("rollback").catch(() => {});
      throw error;
    }
    log("Done. Committed. One audit row written: staging_reset. Next pilot ID P-0001.");
    return { mode: "reset" };
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    if (error instanceof RefusedError) {
      console.error(`REFUSED: ${error.message}`);
      process.exit(2);
    }
    // Messages only: pg errors here carry table and constraint names, not row data.
    console.error(`FAILED: ${error?.message ?? error}`);
    process.exit(1);
  });
}
