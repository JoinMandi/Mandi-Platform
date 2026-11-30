import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import {
  answerNewPassword,
  answerTotp,
  associateTotp,
  cognitoErrorName,
  confirmMemberEmail,
  createMemberAccount,
  deleteMemberAccount,
  secretHash,
  setMemberPassword,
  startPasswordSignIn,
  verifyTotpAndFinish,
} from "./cognito-native";

type Sent = { constructor: { name: string }; input: Record<string, unknown> };
const sent: Sent[] = [];
let replies: unknown[] = [];

beforeEach(() => {
  sent.length = 0;
  replies = [];
  vi.stubEnv("COGNITO_USER_POOL_ID", "af-south-1_pool");
  vi.stubEnv("COGNITO_CLIENT_ID", "client123");
  vi.stubEnv("COGNITO_CLIENT_SECRET", "s3cret");
  vi.stubEnv("APP_URL", "https://app.example");
  vi.spyOn(CognitoIdentityProviderClient.prototype, "send").mockImplementation(
    (async (command: Sent) => {
      sent.push(command);
      return replies.shift() ?? {};
    }) as never,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const hash = (user: string) =>
  createHmac("sha256", "s3cret").update(`${user}client123`).digest("base64");

describe("secretHash", () => {
  it("is HMAC-SHA256(secret, username + clientId) in base64", () => {
    expect(secretHash("u", "c", "k")).toBe(createHmac("sha256", "k").update("uc").digest("base64"));
  });
});

describe("Cognito calls", () => {
  it("starts USER_PASSWORD_AUTH with a SECRET_HASH", async () => {
    replies = [
      {
        ChallengeName: "SOFTWARE_TOKEN_MFA",
        Session: "S1",
        ChallengeParameters: { USER_ID_FOR_SRP: "uuid-1" },
      },
    ];
    const step = await startPasswordSignIn("busi@joinmandi.com", "pw");
    expect(sent[0].constructor.name).toBe("InitiateAuthCommand");
    expect(sent[0].input).toEqual({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: "client123",
      AuthParameters: {
        USERNAME: "busi@joinmandi.com",
        PASSWORD: "pw",
        SECRET_HASH: hash("busi@joinmandi.com"),
      },
    });
    expect(step).toEqual({
      challengeName: "SOFTWARE_TOKEN_MFA",
      session: "S1",
      username: "uuid-1",
      tokens: undefined,
    });
  });

  it("answers the TOTP challenge as Cognito's username", async () => {
    replies = [{ AuthenticationResult: { IdToken: "id.jwt", ExpiresIn: 3600 } }];
    const step = await answerTotp("S1", "uuid-1", "123456");
    expect(sent[0].constructor.name).toBe("RespondToAuthChallengeCommand");
    expect(sent[0].input).toEqual({
      ClientId: "client123",
      ChallengeName: "SOFTWARE_TOKEN_MFA",
      Session: "S1",
      ChallengeResponses: {
        USERNAME: "uuid-1",
        SECRET_HASH: hash("uuid-1"),
        SOFTWARE_TOKEN_MFA_CODE: "123456",
      },
    });
    expect(step.tokens).toEqual({ idToken: "id.jwt", expiresIn: 3600 });
  });

  it("answers NEW_PASSWORD_REQUIRED", async () => {
    await answerNewPassword("S1", "uuid-1", "NewPassword123");
    expect(sent[0].input).toMatchObject({
      ChallengeName: "NEW_PASSWORD_REQUIRED",
      ChallengeResponses: { USERNAME: "uuid-1", NEW_PASSWORD: "NewPassword123" },
    });
  });

  it("associates a TOTP secret on the challenge session", async () => {
    replies = [{ SecretCode: "SECRET", Session: "S2" }];
    expect(await associateTotp("S1")).toEqual({ secret: "SECRET", session: "S2" });
    expect(sent[0].constructor.name).toBe("AssociateSoftwareTokenCommand");
    expect(sent[0].input).toEqual({ Session: "S1" });
  });

  it("verifies the first code, then finishes MFA_SETUP with Verify's session", async () => {
    replies = [
      { Status: "SUCCESS", Session: "S3" },
      { AuthenticationResult: { IdToken: "id.jwt" } },
    ];
    const step = await verifyTotpAndFinish("S2", "uuid-1", "654321");
    expect(sent.map((c) => c.constructor.name)).toEqual([
      "VerifySoftwareTokenCommand",
      "RespondToAuthChallengeCommand",
    ]);
    expect(sent[0].input).toMatchObject({ Session: "S2", UserCode: "654321" });
    expect(sent[1].input).toMatchObject({
      ChallengeName: "MFA_SETUP",
      Session: "S3",
      ChallengeResponses: { USERNAME: "uuid-1", SECRET_HASH: hash("uuid-1") },
    });
    expect(step.tokens?.idToken).toBe("id.jwt");
  });

  it("treats an unverified code as a wrong code", async () => {
    replies = [{ Status: "ERROR" }];
    const failure = await verifyTotpAndFinish("S2", "uuid-1", "000000").catch((e) => e);
    expect(cognitoErrorName(failure)).toBe("CodeMismatchException");
    expect(sent).toHaveLength(1);
  });
});

describe("cognitoErrorName with a Postgres error", () => {
  function pgError(fields: Record<string, unknown>) {
    const e = new Error('insert violates foreign key: Key (user_id)=(uuid-9) is not present');
    e.name = "error";
    return Object.assign(e, { severity: "ERROR", detail: "Key (user_id)=(uuid-9)", ...fields });
  }

  it("logs the code, constraint, table and column names only", () => {
    const e = pgError({
      code: "23503",
      constraint: "questionnaire_runs_user_id_fkey",
      table: "questionnaire_runs",
      column: "user_id",
    });
    const line = cognitoErrorName(e);
    expect(line).toBe("23503 questionnaire_runs_user_id_fkey questionnaire_runs user_id");
    expect(line).not.toContain("uuid-9");
  });

  it("logs the code alone when no object is named", () => {
    expect(cognitoErrorName(pgError({ code: "40001" }))).toBe("40001");
  });

  it("drops a field that is not a plain identifier", () => {
    expect(cognitoErrorName(pgError({ code: "23505", constraint: "x; her@example.com" }))).toBe("23505");
  });

  it("keeps a Cognito error's name", () => {
    const e = Object.assign(new Error("bad"), { name: "UsernameExistsException", code: "nope" });
    expect(cognitoErrorName(e)).toBe("UsernameExistsException");
  });
});

describe("her account (Stage 5)", () => {
  it("creates her with no Cognito email, then sets her own password", async () => {
    replies = [{ User: { Username: "uuid-9", Attributes: [{ Name: "sub", Value: "uuid-9" }] } }, {}];
    const sub = await createMemberAccount("her@example.com", "Her0wnPassword");
    expect(sub).toBe("uuid-9");
    expect(sent[0].constructor.name).toBe("AdminCreateUserCommand");
    expect(sent[0].input).toMatchObject({
      UserPoolId: "af-south-1_pool",
      Username: "her@example.com",
      MessageAction: "SUPPRESS",
      UserAttributes: [
        { Name: "email", Value: "her@example.com" },
        { Name: "email_verified", Value: "false" },
      ],
    });
    expect(String(sent[0].input.TemporaryPassword)).toMatch(/^Aa1.{20,}/);
    expect(sent[1].constructor.name).toBe("AdminSetUserPasswordCommand");
    expect(sent[1].input).toEqual({
      UserPoolId: "af-south-1_pool",
      Username: "uuid-9",
      Password: "Her0wnPassword",
      Permanent: true,
    });
  });

  it("deletes an unkept account by her sub", async () => {
    await deleteMemberAccount("uuid-9");
    expect(sent[0].constructor.name).toBe("AdminDeleteUserCommand");
    expect(sent[0].input).toEqual({ UserPoolId: "af-south-1_pool", Username: "uuid-9" });
  });

  it("confirms her email by her sub", async () => {
    await confirmMemberEmail("uuid-9");
    expect(sent[0].constructor.name).toBe("AdminUpdateUserAttributesCommand");
    expect(sent[0].input).toEqual({
      UserPoolId: "af-south-1_pool",
      Username: "uuid-9",
      UserAttributes: [{ Name: "email_verified", Value: "true" }],
    });
  });

  it("sets her new password by her sub, with no Cognito email", async () => {
    await setMemberPassword("uuid-9", "NewPassword12");
    expect(sent).toHaveLength(1);
    expect(sent[0].constructor.name).toBe("AdminSetUserPasswordCommand");
    expect(sent[0].input).toEqual({
      UserPoolId: "af-south-1_pool",
      Username: "uuid-9",
      Password: "NewPassword12",
      Permanent: true,
    });
  });
});
