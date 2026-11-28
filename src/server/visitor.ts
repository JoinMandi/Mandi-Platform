/**
 * The pseudonymous v4 visitor: her id cookie, her stored price group and her
 * first-touch source. Server-only (reads and sets cookies); call it from
 * Server Actions or Route Handlers.
 */
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { FIRST_TOUCH_COOKIE, LONG_COOKIE_MAX_AGE, VISITOR_COOKIE } from "@/lib/cookies";
import { assignPriceGroup } from "@/lib/domain/price-group";
import { decodeFirstTouch, type FirstTouch } from "@/lib/domain/source";
import type { VisitorRow } from "@/lib/types/database";
import { ensureVisitorRow, findVisitor } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";
import { isProduction } from "@/server/env";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function readFirstTouch(): Promise<FirstTouch | null> {
  return decodeFirstTouch((await cookies()).get(FIRST_TOUCH_COOKIE)?.value);
}

export async function readVisitorId(): Promise<string | null> {
  const raw = (await cookies()).get(VISITOR_COOKIE)?.value?.toLowerCase() ?? "";
  return UUID.test(raw) ? raw : null;
}

/**
 * Returns her stored visitor row, creating it (and the cookie) the first time.
 * The price group is decided once, stored, and read back on every later call.
 */
export async function ensureVisitor(): Promise<VisitorRow> {
  const jar = await cookies();
  const visitorId = (await readVisitorId()) ?? randomUUID();
  const touch = await readFirstTouch();

  const visitor = await withService((db) =>
    ensureVisitorRow(db, {
      visitor_id: visitorId,
      price_group: assignPriceGroup(visitorId),
      source: touch?.source ?? "direct",
      landing_path: touch?.path ?? null,
      landing_host: touch?.host ?? null,
    }),
  );

  jar.set(VISITOR_COOKIE, visitor.visitor_id, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    path: "/",
    maxAge: LONG_COOKIE_MAX_AGE,
  });
  return visitor;
}

/** Her stored visitor row, or null when she has no (valid) visitor cookie. */
export async function currentVisitor(): Promise<VisitorRow | null> {
  const visitorId = await readVisitorId();
  if (!visitorId) return null;
  return withService((db) => findVisitor(db, visitorId));
}
