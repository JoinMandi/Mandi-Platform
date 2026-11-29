"use server";

import type { ConsentResult } from "@/lib/types/models";
import { getSessionUser } from "@/server/auth";
import { writeConsent } from "@/server/consents";
import { insertConsentSession } from "@/server/data/sessions";
import { withUser } from "@/server/db/withUser";
import { recordJoined } from "@/server/journey-events";
import { ensureVisitor } from "@/server/visitor";

const KNOWN_LANGS = new Set(["en", "zu", "xh", "af"]);

function knownLang(languageCode: string | null): string | null {
  return languageCode && KNOWN_LANGS.has(languageCode) ? languageCode : null;
}

/**
 * Records POPIA consent server-side when she accepts on the consent screen.
 * Returns the new session id, or null on a database hiccup.
 */
export async function recordConsent(languageCode: string | null): Promise<string | null> {
  const lang = knownLang(languageCode);
  const user = await getSessionUser();
  try {
    return await withUser(
      user ? { id: user.id, role: user.role } : null,
      (db) => insertConsentSession(db, lang),
    );
  } catch {
    return null;
  }
}

/**
 * v4 consent (C1). Creates her visitor (price group + first-touch source),
 * appends the C1 row with its wording version, and starts her journey at
 * `joined`. `ok: false` means C1 was not stored: the screen must not move on.
 */
export async function acceptV4Consent(languageCode: string | null): Promise<ConsentResult> {
  const lang = knownLang(languageCode);
  const user = await getSessionUser();
  try {
    const visitor = await ensureVisitor();
    const sessionId = await withUser(
      user ? { id: user.id, role: user.role } : null,
      async (db) => {
        const id = await insertConsentSession(db, lang);
        await writeConsent(db, {
          code: "C1",
          language: lang,
          userId: user?.id ?? null,
          visitorId: visitor.visitor_id,
        });
        return id;
      },
    );
    // The consent is the legal record; the research event must not undo it.
    await recordJoined(visitor).catch((error) =>
      console.error("journey joined not recorded", error),
    );
    return { ok: true, sessionId };
  } catch (error) {
    console.error("v4 consent not recorded", error);
    return { ok: false };
  }
}
