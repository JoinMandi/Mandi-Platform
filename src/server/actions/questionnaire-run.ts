"use server";

import { randomBytes } from "node:crypto";
import { getSessionUser } from "@/server/auth";
import { visitorHasConsent } from "@/server/data/consents";
import {
  findRunByToken,
  insertRun,
  listRunItems,
  submitRunByToken,
  upsertRunItem,
} from "@/server/data/questionnaire-runs";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import { currentVisitor } from "@/server/visitor";

/** Fixed version row seeded by db/seeds/public-content.sql. */
const VERSION_ID = "00000000-0000-4000-8000-000000000001";

/** No answers reach the server unless the run's visitor has given C1. */
async function runHasC1(db: Db, visitorId: string | null): Promise<boolean> {
  return visitorId !== null && visitorHasConsent(db, visitorId, "C1");
}

/**
 * Starts a resumable questionnaire run and returns its bearer token, or null.
 * Refused (null) unless her visitor cookie points at a visitor with C1.
 * The token is the only secret needed to load it on another device. The run
 * carries her visitor id and stored first-touch source.
 */
export async function startRun(): Promise<string | null> {
  const user = await getSessionUser();
  try {
    const visitor = await currentVisitor();
    if (!visitor) return null;
    return await withService(async (db) => {
      if (!(await runHasC1(db, visitor.visitor_id))) return null;
      const token = randomBytes(24).toString("base64url");
      await insertRun(db, {
        token,
        user_id: user?.id ?? null,
        version_id: VERSION_ID,
        visitor_id: visitor.visitor_id,
        source: visitor.source,
      });
      return token;
    });
  } catch {
    return null;
  }
}

/**
 * Upserts one answer. Refused unless the run's visitor has C1.
 * Best-effort: local progress remains authoritative. True when the answer is
 * stored, or can never be (the run is gone or already submitted), so the
 * device stops retrying it; false when it should be sent again later.
 */
export async function saveRunAnswer(
  token: string,
  questionKey: string,
  answer: unknown,
): Promise<boolean> {
  if (!token) return true;
  try {
    return await withService(async (db) => {
      const questionnaireRun = await findRunByToken(db, token);
      if (!questionnaireRun || questionnaireRun.status !== "in_progress") return true;
      if (!(await runHasC1(db, questionnaireRun.visitor_id))) return false;
      await upsertRunItem(db, questionnaireRun.id, questionKey, answer);
      return true;
    });
  } catch {
    return false; // never block her answering; the device tries again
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

/**
 * Marks a run submitted so its link no longer resumes. Refused without C1.
 * True when done (or nothing is left to do); false to try again later.
 */
export async function completeRun(token: string): Promise<boolean> {
  if (!token) return true;
  try {
    return await withService(async (db) => {
      const questionnaireRun = await findRunByToken(db, token);
      if (!questionnaireRun) return true;
      if (!(await runHasC1(db, questionnaireRun.visitor_id))) return false;
      await submitRunByToken(db, token);
      return true;
    });
  } catch {
    return false;
  }
}
