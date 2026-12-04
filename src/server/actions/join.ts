"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  NEXT_MONTHS_PATH,
  canonicalAnswers,
  deviceRuns,
  followUpChoice,
  isPaidReason,
  joiningLanguage,
  pathAfterJoining,
  type DeviceRun,
} from "@/lib/domain/joining";
import { hasPaid } from "@/lib/domain/payment";
import { calculateScore } from "@/lib/domain/scoring";
import {
  clientIpFrom,
  looksLikeEmail,
  nativeSigninOn,
  normaliseEmail,
  passwordProblems,
} from "@/lib/domain/signin";
import type { VisitorRow } from "@/lib/types/database";
import { getSessionUser } from "@/server/auth";
import { signinLimit } from "@/server/auth/attempts";
import {
  cognitoErrorName,
  createMemberAccount,
  deleteMemberAccount,
  startPasswordSignIn,
} from "@/server/auth/cognito-native";
import { emailConfirmToken } from "@/server/auth/email-confirm";
import { advanceSignin } from "@/server/auth/signin-flow";
import { clearPendingSignin } from "@/server/auth/signin-state";
import { writeConsent } from "@/server/consents";
import { saveMemberPhone } from "@/server/data/member-contact";
import { insertResponse } from "@/server/data/questionnaire";
import { claimVisitorRuns } from "@/server/data/questionnaire-runs";
import { seedUser } from "@/server/data/users";
import { findVisitorByUser, linkVisitorToUser, setPaidReason } from "@/server/data/visitors";
import type { Db } from "@/server/db/pool";
import { withService, withUser } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { currentJourneyStep } from "@/server/journey-events";
import { alertAfterJoiningStep } from "@/server/pilot-alerts";
import { currentVisitor } from "@/server/visitor";
import { hermiWhatsApp } from "@/server/whatsapp";

/**
 * Joining after the paywall (Stage 5): create the account (C2), what matters
 * most, follow-up contact (C5) and share my summary (C3). Each action returns
 * an error code for the page or redirects to the next step. Nothing she types
 * is logged or put in a URL; logs carry error names only.
 */

export type JoinError =
  | "email"
  | "weakPassword"
  | "tick"
  | "exists"
  | "notPaid"
  | "tooMany"
  | "choose"
  | "phone"
  | "whatsappPhone"
  | "unavailable";

export interface JoinFormState {
  error?: JoinError;
}

const AFTER_ACCOUNT = "/join/what-matters";
const THROTTLED = new Set(["TooManyRequestsException", "LimitExceededException"]);

function ipAddress(): string {
  return clientIpFrom(headers().get("x-forwarded-for"));
}

function ticked(form: FormData, name: string): boolean {
  return form.get(name) === "on";
}

/** A stable id per account and run, so sending the same run twice stores it once. */
function responseIdFor(userId: string, run: DeviceRun): string {
  const hex = createHash("sha256").update(`${userId}\n${canonicalAnswers(run.answers)}`).digest("hex");
  // Shaped as a v4-style UUID (version and variant bits set).
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Everything the new account gets, in one transaction: her profile, her
 * visitor linked, the runs her visitor started, the runs kept on her device,
 * C2, and the welcome email (keyed per account, so it is queued once).
 */
async function keepInAccount(
  db: Db,
  input: { sub: string; email: string; lang: "en" | "af"; visitor: VisitorRow; runs: DeviceRun[] },
): Promise<void> {
  const { sub, email, lang, visitor, runs } = input;
  await seedUser(db, { id: sub, email, language_code: lang });
  if (!(await linkVisitorToUser(db, visitor.visitor_id, sub))) {
    console.warn("[join] visitor already linked to another account");
  }
  await claimVisitorRuns(db, visitor.visitor_id, sub);
  for (const run of runs) {
    const score = calculateScore(run.answers);
    await insertResponse(db, {
      id: responseIdFor(sub, run),
      session_id: null,
      user_id: sub,
      language_code: lang,
      answers: run.answers as Record<string, unknown>,
      meno_score: score.menoScore,
      score_band: score.scoreBand,
      persona: score.persona,
      self_harm_flag: score.selfHarmFlag,
      colleen_flag: score.colleenFlag,
      top_domains: score.topDomains,
      completed_at: run.completedAt ?? undefined,
    });
  }
  await writeConsent(db, { code: "C2", language: lang, userId: sub, visitorId: visitor.visitor_id });

  const number = hermiWhatsApp();
  const origin = emailContext().origin;
  await queueEmail(db, {
    key: `welcome:${sub}`,
    template: "welcome",
    lang,
    to: email,
    params: {
      confirmUrl: `${origin}/join/confirm-email?token=${emailConfirmToken(sub)}`,
      ...(number ? { hermiWhatsApp: number } : {}),
    },
  });
}

function parseRuns(raw: FormDataEntryValue | null): DeviceRun[] {
  if (typeof raw !== "string" || raw.length > 200_000) return [];
  try {
    return deviceRuns(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** TP21, /join/account: her account through the Cognito API, then C2 and the welcome email. */
export async function createAccount(_previous: JoinFormState, form: FormData): Promise<JoinFormState> {
  if (!nativeSigninOn(process.env.NATIVE_SIGNIN_ENABLED)) return { error: "unavailable" };

  const email = normaliseEmail(form.get("email"));
  const password = form.get("password");
  const lang = joiningLanguage(String(form.get("lang") ?? ""));
  const ip = ipAddress();

  if (signinLimit.blocked({ email, ip })) return { error: "tooMany" };
  signinLimit.noteAttempt(ip);
  if (!looksLikeEmail(email)) return { error: "email" };
  if (typeof password !== "string" || passwordProblems(password).length > 0) return { error: "weakPassword" };
  if (!ticked(form, "c2")) return { error: "tick" };

  let visitor: VisitorRow | null;
  try {
    visitor = await currentVisitor();
    if (!visitor || !hasPaid(await currentJourneyStep(visitor.visitor_id))) return { error: "notPaid" };
    // One payment, one account: a visitor already linked to an account signs in instead.
    if (visitor.user_id) return { error: "exists" };
  } catch (error) {
    console.error(`[join] account check failed: ${cognitoErrorName(error)}`);
    return { error: "unavailable" };
  }

  let sub: string;
  try {
    sub = await createMemberAccount(email, password);
  } catch (error) {
    const name = cognitoErrorName(error);
    console.warn(`[join] account failed: ${name}`);
    if (name === "UsernameExistsException") {
      signinLimit.noteFailure(email);
      return { error: "exists" };
    }
    if (name === "InvalidPasswordException") return { error: "weakPassword" };
    return { error: THROTTLED.has(name) ? "tooMany" : "unavailable" };
  }

  const runs = parseRuns(form.get("runs"));
  try {
    await withService((db) => keepInAccount(db, { sub, email, lang, visitor: visitor!, runs }));
  } catch (error) {
    console.error(`[join] keeping her account failed: ${cognitoErrorName(error)}`);
    // Nothing was kept, so remove the Cognito user: she can try again cleanly.
    try {
      await deleteMemberAccount(sub);
    } catch (cleanup) {
      console.error(`[join] removing the unkept account failed: ${cognitoErrorName(cleanup)}`);
    }
    return { error: "unavailable" };
  }
  // Send now; if that fails the row stays pending for the sweep.
  await dispatchEmails({ key: `welcome:${sub}` }).catch(() => undefined);

  // Sign her in on our own pages. The pool's MFA is OPTIONAL, so a new member
  // goes straight on with no app step; she can add one later from Me.
  let path: string;
  try {
    await clearPendingSignin();
    const step = await startPasswordSignIn(email, password);
    const result = await advanceSignin(step, { email, username: email, next: AFTER_ACCOUNT, passedTotp: false });
    path = "path" in result ? result.path : `/signin?next=${encodeURIComponent(AFTER_ACCOUNT)}`;
  } catch (error) {
    console.warn(`[join] first sign-in failed: ${cognitoErrorName(error)}`);
    path = `/signin?next=${encodeURIComponent(AFTER_ACCOUNT)}`;
  }
  redirect(path);
}

/** The signed-in member and her linked visitor, or a redirect to sign in. */
async function memberAndVisitor(back: string): Promise<{ userId: string; role: string; visitor: VisitorRow | null }> {
  const user = await getSessionUser();
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(back)}`);
  const visitor = await withService((db) => findVisitorByUser(db, user.id));
  return { userId: user.id, role: user.role, visitor };
}

/**
 * #pilot-alerts after a joining step (TP65): "New member to match with a
 * doctor" once she has chosen a doctor and given C3, "Payment received" for
 * the other paths. Never stops her joining.
 */
async function teamAlert(visitorId: string): Promise<void> {
  try {
    await alertAfterJoiningStep(visitorId);
  } catch (error) {
    console.error(`[join] team alert failed: ${cognitoErrorName(error)}`);
  }
}

/** TP34, /join/what-matters: saves paid_reason. */
export async function chooseWhatMatters(_previous: JoinFormState, form: FormData): Promise<JoinFormState> {
  const reason = form.get("reason");
  if (!isPaidReason(reason)) return { error: "choose" };
  const { visitor } = await memberAndVisitor("/join/what-matters");
  if (!visitor) return { error: "notPaid" };
  try {
    await withService((db) => setPaidReason(db, visitor.visitor_id, reason));
  } catch (error) {
    console.error(`[join] what matters failed: ${cognitoErrorName(error)}`);
    return { error: "unavailable" };
  }
  await teamAlert(visitor.visitor_id);
  redirect("/join/follow-up");
}

/** TP35, /join/follow-up: C5 with the channels she ticked, and her optional cellphone. */
export async function saveFollowUp(_previous: JoinFormState, form: FormData): Promise<JoinFormState> {
  const choice = followUpChoice({
    checkIns: ticked(form, "checkIns"),
    whatsapp: ticked(form, "whatsapp"),
    phone: form.get("phone"),
  });
  if (!choice.ok) return { error: choice.error };
  const lang = joiningLanguage(String(form.get("lang") ?? ""));
  const { userId, role, visitor } = await memberAndVisitor("/join/follow-up");
  try {
    await withUser({ id: userId, role }, async (db) => {
      if (choice.channels.length > 0) {
        await writeConsent(db, {
          code: "C5",
          language: lang,
          userId,
          visitorId: visitor?.visitor_id ?? null,
          channels: choice.channels,
        });
      }
      if (choice.phone) await saveMemberPhone(db, userId, choice.phone);
    });
  } catch (error) {
    console.error(`[join] follow-up failed: ${cognitoErrorName(error)}`);
    return { error: "unavailable" };
  }
  redirect(pathAfterJoining(visitor?.paid_reason ?? null));
}

/** TP30, /join/share: C3 on the doctor path, before matching. */
export async function shareSummary(_previous: JoinFormState, form: FormData): Promise<JoinFormState> {
  if (!ticked(form, "c3")) return { error: "tick" };
  const lang = joiningLanguage(String(form.get("lang") ?? ""));
  const { userId, role, visitor } = await memberAndVisitor("/join/share");
  try {
    await withUser({ id: userId, role }, (db) =>
      writeConsent(db, { code: "C3", language: lang, userId, visitorId: visitor?.visitor_id ?? null }),
    );
  } catch (error) {
    console.error(`[join] share failed: ${cognitoErrorName(error)}`);
    return { error: "unavailable" };
  }
  if (visitor) await teamAlert(visitor.visitor_id);
  redirect(NEXT_MONTHS_PATH);
}
