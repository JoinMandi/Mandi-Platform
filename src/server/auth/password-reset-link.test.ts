import { describe, expect, it } from "vitest";
import { emailConfirmToken, readEmailConfirmToken } from "./email-confirm";
import { RESET_MINUTES, passwordResetToken, readPasswordResetToken } from "./password-reset-link";

const SUB = "0f1e2d3c-4b5a-4968-8776-655443322110";
const SECRET = "x".repeat(32);
const NOW = Date.UTC(2026, 10, 30, 9);

describe("password reset link", () => {
  it("reads back her sub and a fresh nonce, in the email allowlist's characters", () => {
    const a = passwordResetToken(SUB, NOW, SECRET);
    const b = passwordResetToken(SUB, NOW, SECRET);
    expect(readPasswordResetToken(a.token, NOW, SECRET)).toEqual({ sub: SUB, nonce: a.nonce });
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.nonce).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{8,200}$/);
  });

  it("works for one hour only", () => {
    const { token } = passwordResetToken(SUB, NOW, SECRET);
    expect(readPasswordResetToken(token, NOW + (RESET_MINUTES - 1) * 60_000, SECRET)).not.toBeNull();
    expect(readPasswordResetToken(token, NOW + (RESET_MINUTES + 1) * 60_000, SECRET)).toBeNull();
  });

  it("is not a confirm-email link, and a confirm-email link is not a reset link", () => {
    const reset = passwordResetToken(SUB, NOW, SECRET).token;
    const confirm = emailConfirmToken(SUB, NOW, SECRET);
    expect(readEmailConfirmToken(reset, NOW, SECRET)).toBeNull();
    expect(readPasswordResetToken(confirm, NOW, SECRET)).toBeNull();
  });

  it("refuses a changed token or another secret", () => {
    const { token } = passwordResetToken(SUB, NOW, SECRET);
    expect(readPasswordResetToken(`${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`, NOW, SECRET)).toBeNull();
    expect(readPasswordResetToken(`A${token}`, NOW, SECRET)).toBeNull();
    expect(readPasswordResetToken(token, NOW, "y".repeat(32))).toBeNull();
    expect(readPasswordResetToken(null, NOW, SECRET)).toBeNull();
  });
});
