"use server";

import { getSessionUser } from "@/server/auth";
import { withUser } from "@/server/db/withUser";
import {
  createConsultation,
  latestConsultationForUser,
  setRecordingConsent,
} from "@/server/data/consultations";
import type { ConsultationRow } from "@/lib/types/database";

const SIGNED_OUT = "Please sign in first.";

export async function bookConsultation(args: {
  doctorName: string;
  appointmentAt?: string | null;
}): Promise<{ ok: true; id?: string } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    const row = await withUser({ id: user.id, role: user.role }, (db) =>
      createConsultation(db, {
        user_id: user.id,
        doctor_name: args.doctorName,
        appointment_at: args.appointmentAt ?? null,
        recording_consent: true,
      }),
    );
    return row ? { ok: true, id: row.id } : { ok: false, error: "Could not book. Please try again." };
  } catch {
    return { ok: false, error: "Could not book. Please try again." };
  }
}

export async function recordConsent(consultationId: string): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user) return { ok: false };
  try {
    const row = await withUser({ id: user.id, role: user.role }, (db) =>
      setRecordingConsent(db, consultationId, true),
    );
    return { ok: !!row };
  } catch {
    return { ok: false };
  }
}

export async function fetchLatestConsultation(): Promise<ConsultationRow | null> {
  const user = await getSessionUser();
  if (!user) return null;
  try {
    return await withUser({ id: user.id, role: user.role }, (db) =>
      latestConsultationForUser(db, user.id),
    );
  } catch {
    return null;
  }
}
