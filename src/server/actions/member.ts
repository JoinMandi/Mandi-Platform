"use server";

/**
 * The member area's mutations (Stage 8a). Each checks she is a member
 * (requireMember), works out what is allowed on the server, writes through
 * the data layer and revalidates the member area.
 *
 * - saveDiary (TP25): today's answers. The items are worked out here from her
 *   latest blanket, never taken from the form. Saving again the same day
 *   updates the day.
 * - markLessonWatched (TP26): only a lesson with a video, played to the end.
 * - setMemberLanguage (TP64b): English or Afrikaans, for the member area and
 *   her next emails.
 * - withdrawConsent (TP63): writes a withdrawn row through writeConsent, with
 *   her visitor id so matching sees it. Withdrawn C3 takes her out of the
 *   matching queue (it lists only women whose latest C3 is a grant); withdrawn
 *   C5 stops check-in contact (checkinChannels).
 * - sendDataRequest (TP72): logged the day it arrives.
 */
import { revalidatePath } from "next/cache";
import { canMarkDone, findLesson } from "@/lib/domain/lessons";
import {
  answerBy,
  canWithdraw,
  isDataRequestKind,
  requestDetails,
} from "@/lib/domain/member";
import { readDiaryDay } from "@/lib/domain/member-diary";
import { longDate, sastDay } from "@/lib/domain/member-dates";
import { writeConsent } from "@/server/consents";
import { insertDataRequest } from "@/server/data/data-requests";
import { saveDiaryDay } from "@/server/data/diary";
import { markLessonDone } from "@/server/data/lessons";
import { setUserLanguage } from "@/server/data/users";
import { withUser } from "@/server/db/withUser";
import { diaryScreen, requireMember } from "@/server/member";

export type MemberActionResult = { ok: true } | { ok: false; error: "missing" | "invalid" | "unavailable" };

function revalidateMemberArea() {
  revalidatePath("/my-journey", "layout");
}

/** TP25: today's diary. */
export async function saveDiary(values: Record<string, unknown>): Promise<MemberActionResult> {
  const m = await requireMember("/my-journey/diary");
  const now = new Date();
  const { today, items } = await diaryScreen(m, now);
  const day = readDiaryDay(values ?? {}, items);
  if (!day) return { ok: false, error: "missing" };
  try {
    await withUser({ id: m.user.id, role: m.user.role }, (db) => saveDiaryDay(db, m.user.id, today, day));
  } catch {
    console.error("[member] diary save failed");
    return { ok: false, error: "unavailable" };
  }
  revalidateMemberArea();
  return { ok: true };
}

/** TP26: she played a lesson to the end. */
export async function markLessonWatched(lessonId: string): Promise<MemberActionResult> {
  const m = await requireMember("/my-journey/learn");
  const lesson = findLesson(lessonId);
  if (!lesson || !canMarkDone(lesson)) return { ok: false, error: "invalid" };
  try {
    await withUser({ id: m.user.id, role: m.user.role }, (db) => markLessonDone(db, m.user.id, lesson.id));
  } catch {
    console.error("[member] lesson save failed");
    return { ok: false, error: "unavailable" };
  }
  revalidateMemberArea();
  return { ok: true };
}

/** TP64b: English or Afrikaans. */
export async function setMemberLanguage(lang: string): Promise<MemberActionResult> {
  if (lang !== "en" && lang !== "af") return { ok: false, error: "invalid" };
  const m = await requireMember("/my-journey/me");
  try {
    const changed = await withUser({ id: m.user.id, role: m.user.role }, (db) => setUserLanguage(db, m.user.id, lang));
    if (!changed) return { ok: false, error: "unavailable" };
  } catch {
    console.error("[member] language change failed");
    return { ok: false, error: "unavailable" };
  }
  revalidateMemberArea();
  return { ok: true };
}

/** TP63: withdraw one consent. Asked once to confirm on the screen first. */
export async function withdrawConsent(code: string): Promise<MemberActionResult> {
  if (!canWithdraw(code)) return { ok: false, error: "invalid" };
  const m = await requireMember("/my-journey/privacy");
  try {
    await withUser({ id: m.user.id, role: m.user.role }, (db) =>
      writeConsent(db, {
        code,
        action: "withdrawn",
        language: m.lang,
        userId: m.user.id,
        visitorId: m.visitor?.visitor_id ?? null,
      }),
    );
  } catch {
    console.error(`[member] withdraw ${code} failed`);
    return { ok: false, error: "unavailable" };
  }
  revalidateMemberArea();
  return { ok: true };
}

export type DataRequestResult =
  | { ok: true; date: string; by: string }
  | { ok: false; error: "choose" | "unavailable" };

/** TP72: her request, logged today. */
export async function sendDataRequest(input: { kind: unknown; details?: unknown }): Promise<DataRequestResult> {
  if (!isDataRequestKind(input?.kind)) return { ok: false, error: "choose" };
  const kind = input.kind;
  const m = await requireMember("/my-journey/data");
  const today = sastDay(new Date());
  try {
    await withUser({ id: m.user.id, role: m.user.role }, (db) =>
      insertDataRequest(db, { userId: m.user.id, kind, details: requestDetails(kind, input.details) }),
    );
  } catch {
    console.error("[member] data request failed");
    return { ok: false, error: "unavailable" };
  }
  return { ok: true, date: longDate(today, m.lang), by: longDate(answerBy(today), m.lang) };
}
