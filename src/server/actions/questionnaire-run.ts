"use server";

import { randomBytes } from "node:crypto";
import { getSessionUser } from "@/server/auth";
import {
  findRunByToken,
  insertRun,
  listRunItems,
  submitRunByToken,
  upsertRunItem,
} from "@/server/data/questionnaire-runs";
import { withService } from "@/server/db/withUser";
import { currentVisitor, readFirstTouch } from "@/server/visitor";

/** Fixed version row seeded by db/seeds/public-content.sql. */
const VERSION_ID = "00000000-0000-4000-8000-000000000001";

/**
 * Starts a resumable questionnaire run and returns its bearer token.
 * The token is the only secret needed to load it on another device.
 * The run carries her visitor id and first-touch source when she has them.
 */
export async function startRun(): Promise<string | null> {
  const user = await getSessionUser();
  try {
    const visitor = await currentVisitor().catch(() => null);
    const touch = await readFirstTouch();
    return await withService(async (db) => {
      const token = randomBytes(24).toString("base64url");
      await insertRun(db, {
        token,
        user_id: user?.id ?? null,
        version_id: VERSION_ID,
        visitor_id: visitor?.visitor_id ?? null,
        source: visitor?.source ?? touch?.source ?? null,
      });
      return token;
    });
  } catch {
    return null;
  }
}

/** Upserts one answer. Best-effort: local progress remains authoritative. */
export async function saveRunAnswer(
  token: string,
  questionKey: string,
  answer: unknown,
): Promise<void> {
  if (!token) return;
  try {
    await withService(async (db) => {
      const questionnaireRun = await findRunByToken(db, token);
      if (!questionnaireRun || questionnaireRun.status !== "in_progress") return;
      await upsertRunItem(db, questionnaireRun.id, questionKey, answer);
    });
  } catch {
    /* best-effort — never block her answering */
  }
}

/** Loads a run by token, or null when missing/submitted. */
export async function loadRun(
  token: string,
): Promise<{ answers: Record<string, unknown> } | null> {
  if (!token) return null;
  try {
    return await withService(async (db) => {
      const questionnaireRun = await findRunByToken(db, token);
      if (!questionnaireRun || questionnaireRun.status !== "in_progress") {
        return null;
      }
      const items = await listRunItems(db, questionnaireRun.id);
      const answers: Record<string, unknown> = {};
      for (const item of items) answers[item.question_key] = item.answer;
      return { answers };
    });
  } catch {
    return null;
  }
}

/** Marks a run submitted so its link no longer resumes. */
export async function completeRun(token: string): Promise<void> {
  if (!token) return;
  try {
    await withService((db) => submitRunByToken(db, token));
  } catch {
    /* best-effort */
  }
}
