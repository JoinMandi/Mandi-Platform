import { NextResponse } from "next/server";
import {
  DOCTOR_APPLICATION_MAX_BYTES,
  isAllowedOrigin,
  validateDoctorApplication,
} from "@/lib/domain/doctor-application";
import { clientIpFrom } from "@/lib/domain/signin";
import { doctorApplicationLimiter as limiter, saveDoctorApplication } from "@/server/doctor-applications";

export const dynamic = "force-dynamic";

function cors(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { "cache-control": "no-store", vary: "Origin" };
  if (isAllowedOrigin(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}

function json(body: unknown, status: number, origin: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...cors(origin), ...extra } });
}

/** The browser's preflight for the JSON POST from joinmandi.com. */
export function OPTIONS(req: Request) {
  const origin = req.headers.get("origin");
  if (!isAllowedOrigin(origin)) {
    return new NextResponse(null, { status: 403, headers: cors(null) });
  }
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...cors(origin),
      "access-control-allow-methods": "POST",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "600",
    },
  });
}

/**
 * The doctor application form on joinmandi.com posts here. Only joinmandi.com
 * and www.joinmandi.com,
 * a limited number per IP, small bodies only. Validation is unchanged from
 * the old applyDoctor action. Nothing about her is logged or returned.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!isAllowedOrigin(origin)) {
    return json({ ok: false, error: "forbidden" }, 403, null);
  }

  const ip = clientIpFrom(req.headers.get("x-forwarded-for"));
  if (!limiter.allow(ip)) {
    return json({ ok: false, error: "rate_limited" }, 429, origin, {
      "retry-after": String(limiter.retryAfter(ip)),
    });
  }

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > DOCTOR_APPLICATION_MAX_BYTES) {
    return json({ ok: false, error: "too_large" }, 413, origin);
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > DOCTOR_APPLICATION_MAX_BYTES) {
    return json({ ok: false, error: "too_large" }, 413, origin);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  const check = validateDoctorApplication(body);
  if (!check.ok) {
    return json({ ok: false, error: check.error }, 400, origin);
  }

  const saved = await saveDoctorApplication(check.value);
  return saved
    ? json({ ok: true }, 201, origin)
    : json({ ok: false, error: "unavailable" }, 503, origin);
}
