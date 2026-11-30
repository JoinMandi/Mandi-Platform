import { createHmac, randomBytes } from "node:crypto";
import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  AssociateSoftwareTokenCommand,
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  VerifySoftwareTokenCommand,
  type AuthenticationResultType,
} from "@aws-sdk/client-cognito-identity-provider";
import { cognitoConfig } from "@/server/auth/cognito";

/**
 * Native sign-in (Stage 5a): our server talks to Cognito's public auth API.
 * Cognito keeps the accounts, passwords and TOTP secrets; nothing here is
 * stored, and no password or code is ever logged.
 *
 * The app client has a secret, so every call carries SECRET_HASH. The client
 * must allow ALLOW_USER_PASSWORD_AUTH (infra/identity.tf).
 */

let client: CognitoIdentityProviderClient | undefined;

function cognito(): CognitoIdentityProviderClient {
  client ??= new CognitoIdentityProviderClient({ region: cognitoConfig().region });
  return client;
}

export function secretHash(username: string, clientId: string, clientSecret: string): string {
  return createHmac("sha256", clientSecret).update(username + clientId).digest("base64");
}

/** What a step of the conversation with Cognito returned. */
export interface CognitoStep {
  challengeName?: string;
  /** Cognito's opaque session for the next call. */
  session?: string;
  /** Cognito's own username (USER_ID_FOR_SRP) when it reports one. */
  username?: string;
  tokens?: { idToken: string; expiresIn: number };
}

function toStep(output: {
  ChallengeName?: string;
  Session?: string;
  ChallengeParameters?: Record<string, string>;
  AuthenticationResult?: AuthenticationResultType;
}): CognitoStep {
  const result = output.AuthenticationResult;
  return {
    challengeName: output.ChallengeName,
    session: output.Session,
    username: output.ChallengeParameters?.USER_ID_FOR_SRP,
    tokens:
      result?.IdToken
        ? { idToken: result.IdToken, expiresIn: result.ExpiresIn ?? 3600 }
        : undefined,
  };
}

export async function startPasswordSignIn(email: string, password: string): Promise<CognitoStep> {
  const { clientId, clientSecret } = cognitoConfig();
  const output = await cognito().send(
    new InitiateAuthCommand({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId,
      AuthParameters: {
        USERNAME: email,
        PASSWORD: password,
        SECRET_HASH: secretHash(email, clientId, clientSecret),
      },
    }),
  );
  return toStep(output);
}

async function respond(
  challengeName: "SOFTWARE_TOKEN_MFA" | "NEW_PASSWORD_REQUIRED" | "MFA_SETUP",
  session: string,
  username: string,
  answers: Record<string, string>,
): Promise<CognitoStep> {
  const { clientId, clientSecret } = cognitoConfig();
  const output = await cognito().send(
    new RespondToAuthChallengeCommand({
      ClientId: clientId,
      ChallengeName: challengeName,
      Session: session,
      ChallengeResponses: {
        USERNAME: username,
        SECRET_HASH: secretHash(username, clientId, clientSecret),
        ...answers,
      },
    }),
  );
  return toStep(output);
}

export function answerTotp(session: string, username: string, code: string) {
  return respond("SOFTWARE_TOKEN_MFA", session, username, {
    SOFTWARE_TOKEN_MFA_CODE: code,
  });
}

export function answerNewPassword(session: string, username: string, newPassword: string) {
  return respond("NEW_PASSWORD_REQUIRED", session, username, {
    NEW_PASSWORD: newPassword,
  });
}

/** MFA_SETUP, part 1: Cognito makes a TOTP secret for her app. */
export async function associateTotp(
  session: string,
): Promise<{ secret: string; session: string }> {
  const output = await cognito().send(new AssociateSoftwareTokenCommand({ Session: session }));
  if (!output.SecretCode || !output.Session) {
    throw new Error("AssociateSoftwareToken returned no secret");
  }
  return { secret: output.SecretCode, session: output.Session };
}

/** MFA_SETUP, part 2: check her first code, then finish the challenge. */
export async function verifyTotpAndFinish(
  session: string,
  username: string,
  code: string,
): Promise<CognitoStep> {
  const verified = await cognito().send(
    new VerifySoftwareTokenCommand({
      Session: session,
      UserCode: code,
      FriendlyDeviceName: "Authenticator app",
    }),
  );
  if (verified.Status !== "SUCCESS" || !verified.Session) {
    throw Object.assign(new Error("TOTP not verified"), { name: "CodeMismatchException" });
  }
  return respond("MFA_SETUP", verified.Session, username, {});
}

// ── Her account (Stage 5) ───────────────────────────────────────

/** A throwaway password Cognito needs for AdminCreateUser; replaced at once. */
function temporaryPassword(): string {
  // Meets the pool policy: lower, upper, digit, 12+ characters.
  return `Aa1${randomBytes(24).toString("base64url")}`;
}

/**
 * Creates her member account with the password she chose (TP21). Made with
 * the admin API so Cognito sends no email of its own: the welcome email
 * confirms her address instead. Her email stays unverified until then.
 * Returns her Cognito sub. UsernameExistsException means she has an account.
 */
export async function createMemberAccount(email: string, password: string): Promise<string> {
  const { userPoolId } = cognitoConfig();
  const created = await cognito().send(
    new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: email,
      MessageAction: "SUPPRESS",
      TemporaryPassword: temporaryPassword(),
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "email_verified", Value: "false" },
      ],
    }),
  );
  const sub = created.User?.Attributes?.find((a) => a.Name === "sub")?.Value;
  const username = created.User?.Username ?? email;
  await cognito().send(
    new AdminSetUserPasswordCommand({
      UserPoolId: userPoolId,
      Username: username,
      Password: password,
      Permanent: true,
    }),
  );
  if (!sub) throw Object.assign(new Error("AdminCreateUser returned no sub"), { name: "NoSub" });
  return sub;
}

/** Removes an account whose joining failed before anything was kept, so she can try again. */
export async function deleteMemberAccount(sub: string): Promise<void> {
  const { userPoolId } = cognitoConfig();
  await cognito().send(new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: sub }));
}

/** The welcome email's link: marks her email address verified. */
export async function confirmMemberEmail(sub: string): Promise<void> {
  const { userPoolId } = cognitoConfig();
  await cognito().send(
    new AdminUpdateUserAttributesCommand({
      UserPoolId: userPoolId,
      Username: sub,
      UserAttributes: [{ Name: "email_verified", Value: "true" }],
    }),
  );
}

/** Forgot password, part 1: Cognito emails her a code (when the account exists). */
export async function sendPasswordResetCode(email: string): Promise<void> {
  const { clientId, clientSecret } = cognitoConfig();
  await cognito().send(
    new ForgotPasswordCommand({
      ClientId: clientId,
      Username: email,
      SecretHash: secretHash(email, clientId, clientSecret),
    }),
  );
}

/** Forgot password, part 2: the code from that email and her new password. */
export async function resetPasswordWithCode(email: string, code: string, password: string): Promise<void> {
  const { clientId, clientSecret } = cognitoConfig();
  await cognito().send(
    new ConfirmForgotPasswordCommand({
      ClientId: clientId,
      Username: email,
      ConfirmationCode: code,
      Password: password,
      SecretHash: secretHash(email, clientId, clientSecret),
    }),
  );
}

/** The error's name only. Cognito messages can echo input, so they are never kept. */
export function cognitoErrorName(error: unknown): string {
  return error instanceof Error && error.name ? error.name : "UnknownError";
}
