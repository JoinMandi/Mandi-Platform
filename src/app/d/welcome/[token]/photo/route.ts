/**
 * Stage 7c: the doctor's photo from her onboarding link. A Route Handler
 * rather than a Server Action, so a photo of up to 5 MB fits without raising
 * the body limit for every action. JPEG or PNG, checked on the server by the
 * file's own bytes (src/server/doctor-photos.ts). Rate limited per IP address.
 */
import { NextResponse } from "next/server";
import { PHOTO_MAX_BYTES } from "@/lib/domain/doctor-onboarding";
import { onboardingAllowed, uploadOnboardingPhoto } from "@/server/doctor-onboarding";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function reply(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(req: Request, { params }: { params: { token: string } }) {
  if (!onboardingAllowed(req.headers.get("x-forwarded-for"))) return reply({ ok: false, error: "rateLimited" }, 429);
  // Refuse a body that says it is too large before reading it (a little room for the form's own bytes).
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > PHOTO_MAX_BYTES + 64 * 1024) return reply({ ok: false, error: "tooBig" }, 413);
  let file: FormDataEntryValue | null = null;
  try {
    file = (await req.formData()).get("photo");
  } catch {
    return reply({ ok: false, error: "empty" }, 400);
  }
  const result = await uploadOnboardingPhoto(params.token, file);
  if (result.ok) return reply({ ok: true, url: result.url }, 200);
  const status = result.error === "gone" ? 404 : result.error === "failed" ? 502 : 400;
  return reply({ ok: false, error: result.error }, status);
}
