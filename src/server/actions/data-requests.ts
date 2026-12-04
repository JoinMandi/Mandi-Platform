"use server";

import { revalidatePath } from "next/cache";
import { answerBy, isDataRequestId } from "@/lib/domain/member";
import type { AdminDataRequest, CloseDataRequestResult } from "@/lib/types/models";
import { requireAdmin } from "@/server/auth";
import { closeDataRequest, listDataRequestsForAdmin } from "@/server/data/data-requests";
import { withUser } from "@/server/db/withUser";

/** /admin/data-requests: every POPIA request, open first, with the day to answer by. */
export async function fetchDataRequests(): Promise<AdminDataRequest[]> {
  const actor = await requireAdmin();
  const rows = await withUser({ id: actor.id, role: actor.role }, (db) => listDataRequestsForAdmin(db));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    receivedOn: r.received_on,
    answerBy: answerBy(r.received_on),
    email: r.email,
    closedAt: r.closed_at,
  }));
}

/**
 * "Mark answered": sets closed_at, so the request leaves the open list and the
 * 25-day alert no longer picks it up. Logs the error name only.
 */
export async function markDataRequestAnswered(id: unknown): Promise<CloseDataRequestResult> {
  const actor = await requireAdmin();
  if (!isDataRequestId(id)) return { ok: false, error: "invalid" };
  try {
    const closed = await withUser({ id: actor.id, role: actor.role }, (db) => closeDataRequest(db, id));
    if (!closed) return { ok: false, error: "notOpen" };
  } catch (error) {
    console.error(`[data-requests] not closed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
  revalidatePath("/admin/data-requests");
  return { ok: true };
}
