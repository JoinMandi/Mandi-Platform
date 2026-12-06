/**
 * Doctor photos (the team on /admin/doctors, the doctor on her onboarding
 * link). Server only. JPEG or PNG, up to 5 MB, checked here by the file's
 * own bytes before anything is stored; stored in the existing doctor photo
 * storage (S3, served at /media/doctor-photos/...).
 */
import { photoCheck, type PhotoIssue } from "@/lib/domain/doctor-onboarding";
import { putPublicImage } from "@/server/storage";

export type PhotoResult = { ok: true; url: string } | { ok: false; error: PhotoIssue | "failed" };

export async function storeDoctorPhoto(file: unknown): Promise<PhotoResult> {
  if (!(file instanceof Blob)) return { ok: false, error: "empty" };
  // Size first, so a large upload is refused before it is read.
  const sizeOnly = photoCheck(file.size, new Uint8Array([0xff, 0xd8, 0xff]));
  if (!sizeOnly.ok) return { ok: false, error: sizeOnly.issue };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = photoCheck(bytes.length, bytes.subarray(0, 16));
  if (!checked.ok) return { ok: false, error: checked.issue };
  try {
    return { ok: true, url: await putPublicImage(bytes, checked.type, "doctor-photos") };
  } catch (error) {
    console.error(`[doctor-photos] upload failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
}
