import { createHmac } from "node:crypto";
import {
  AssociateSoftwareTokenCommand,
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

/** The error's name only. Cognito messages can echo input, so they are never kept. */
export function cognitoErrorName(error: unknown): string {
  return error instanceof Error && error.name ? error.name : "UnknownError";
}
