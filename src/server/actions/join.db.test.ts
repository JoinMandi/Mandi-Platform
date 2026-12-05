import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { VisitorRow } from "@/lib/types/database";

/**
 * createAccount against the real local database (`npm run test:db`): the data
 * layer, the service role and the triggers run for real. Cognito, cookies,
 * the visitor cookie and the email sender are faked.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;

const SUB = "abababab-1111-4111-8111-000000000001";
const VISITOR_ID = "abababab-2222-4222-8222-000000000001";
const RUN_ID = "abababab-3333-4333-8333-000000000001";
const VERSION = "abababab-4444-4444-8444-000000000001";

const h = vi.hoisted(() => ({ visitor: null as VisitorRow | null }));

vi.mock("next/headers", () => ({ headers: () => new Headers({ "x-forwarded-for": "41.0.0.10" }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));
vi.mock("@/server/visitor", () => ({ currentVisitor: async () => h.visitor }));
vi.mock("@/server/journey-events", () => ({ currentJourneyStep: async () => "paid" }));
vi.mock("@/server/auth/signin-state", () => ({ clearPendingSignin: async () => {} }));
vi.mock("@/server/auth/signin-flow", () => ({ advanceSignin: async () => ({ path: "/join/what-matters" }) }));
vi.mock("@/server/auth/cognito-native", () => ({
  createMemberAccount: async () => SUB,
  deleteMemberAccount: async () => {},
  startPasswordSignIn: async () => ({ tokens: { idToken: "id.jwt", expiresIn: 3600 } }),
  cognitoErrorName: (e: unknown) => (e instanceof Error ? e.name : "UnknownError"),
}));
vi.mock("@/server/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/email")>()),
  dispatchEmails: async () => ({ claimed: 0, sent: 0, retry: 0, failed: 0 }),
}));

import { createAccount } from "./join";

async function cleanUp(owner: Client) {
  await owner.query(`delete from web.email_outbox where idempotency_key = $1`, [`welcome:${SUB}`]);
  await owner.query(`delete from web.questionnaire_runs where id = $1`, [RUN_ID]);
  await owner.query(`delete from web.users where id = $1`, [SUB]);
  await owner.query(`delete from research.visitors where visitor_id = $1`, [VISITOR_ID]);
}

describe.skipIf(!ownerUrl)("createAccount against the database", () => {
  const owner = ownerUrl ? new Client({ connectionString: ownerUrl }) : null;

  beforeAll(async () => {
    if (!owner) return;
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", "true");
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    vi.stubEnv("APP_URL", "https://staging.joinmandi.co.za");
    vi.stubEnv("DATABASE_SSL", "false");
    if (process.env.TEST_APP_DATABASE_URL) vi.stubEnv("DATABASE_APP_URL", process.env.TEST_APP_DATABASE_URL);
    if (process.env.TEST_SERVICE_DATABASE_URL) vi.stubEnv("DATABASE_SERVICE_URL", process.env.TEST_SERVICE_DATABASE_URL);
    await owner.connect();
    await cleanUp(owner);
    await owner.query(
      `insert into web.questionnaire_versions (id, version, definition, published_at)
       values ($1,'v-join-db','{}'::jsonb, now()) on conflict do nothing`,
      [VERSION],
    );
    const visitor = await owner.query<VisitorRow>(
      `insert into research.visitors (visitor_id, price_group, source) values ($1,'A','direct') returning *`,
      [VISITOR_ID],
    );
    h.visitor = visitor.rows[0];
    // She finished her questionnaire before she had an account.
    await owner.query(
      `insert into web.questionnaire_runs (id, user_id, version_id, visitor_id, status, submitted_at)
       values ($1, null, $2, $3, 'submitted', now())`,
      [RUN_ID, VERSION, VISITOR_ID],
    );
    await owner.query(
      `insert into web.questionnaire_items (run_id, question_key, answer) values ($1,'q1','"2"'::jsonb)`,
      [RUN_ID],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await cleanUp(owner);
    await owner.end();
    vi.unstubAllEnvs();
  });

  it("creates her account and links her submitted run to it", async () => {
    const form = new FormData();
    form.set("email", "join-db@example.test");
    form.set("password", "Her-0wn-Password");
    form.set("c2", "on");
    form.set("lang", "en");

    const outcome = await createAccount({}, form).then(
      (state) => ({ state }),
      (error: { path?: string }) => {
        if (error.path) return { redirect: error.path };
        throw error;
      },
    );
    expect(outcome).toEqual({ redirect: "/join/what-matters" });

    const user = await owner!.query(`select id from web.users where id = $1`, [SUB]);
    expect(user.rows).toHaveLength(1);
    const run = await owner!.query(`select user_id, status from web.questionnaire_runs where id = $1`, [RUN_ID]);
    expect(run.rows[0]).toEqual({ user_id: SUB, status: "submitted" });
    const visitor = await owner!.query(`select user_id from research.visitors where visitor_id = $1`, [VISITOR_ID]);
    expect(visitor.rows[0].user_id).toBe(SUB);
  });
});
