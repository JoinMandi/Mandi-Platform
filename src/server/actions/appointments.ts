"use server";

import { revalidatePath } from "next/cache";
import { requireAdminAal2 } from "@/server/auth";
import { recordAppointment, type RecordResult } from "@/server/appointments";

/**
 * /admin/matching, "Record an appointment" (Stage 7a): the team enters the
 * date and time (SAST) and the kind for a matched woman. Sends her doctor the
 * new appointment email (TP47) and shows her appointment card. Admin with MFA only.
 */
export async function recordAppointmentAction(input: {
  pilotId: string;
  kind: string;
  day: string;
  time: string;
}): Promise<RecordResult> {
  const admin = await requireAdminAal2();
  const result = await recordAppointment({
    pilotId: String(input.pilotId),
    kind: input.kind,
    day: input.day,
    time: input.time,
    adminId: admin.id,
  });
  if (result.ok) {
    revalidatePath("/admin/matching");
    revalidatePath("/my-journey", "layout");
  }
  return result;
}
