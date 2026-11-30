import { describe, expect, it } from "vitest";
import { CONFIRM_DAYS, emailConfirmToken, readEmailConfirmToken } from "./email-confirm";

const SUB = "0f1e2d3c-4b5a-4968-8776-655443322110";
const SECRET = "x".repeat(32);
const NOW = Date.UTC(2026, 10, 30);

describe("email confirm token", () => {
  it("reads back her sub", () => {
    const token = emailConfirmToken(SUB, NOW, SECRET);
    expect(readEmailConfirmToken(token, NOW, SECRET)).toBe(SUB);
    expect(token).not.toContain("@");
  });

  it("runs out after the confirm window", () => {
    const token = emailConfirmToken(SUB, NOW, SECRET);
    const later = NOW + (CONFIRM_DAYS + 1) * 24 * 60 * 60 * 1000;
    expect(readEmailConfirmToken(token, later, SECRET)).toBeNull();
  });

  it("refuses a changed token or another secret", () => {
    const token = emailConfirmToken(SUB, NOW, SECRET);
    const payload = token.slice(0, -43);
    const sig = token.slice(-43);
    const other = Buffer.from(`11111111-1111-4111-8111-111111111111.${9999999999}`).toString("base64url");
    expect(readEmailConfirmToken(`${other}${sig}`, NOW, SECRET)).toBeNull();
    expect(readEmailConfirmToken(`${payload}${sig.slice(0, -1)}A`, NOW, SECRET)).toBeNull();
    expect(token).toMatch(/^[A-Za-z0-9_-]{8,200}$/);
    expect(readEmailConfirmToken(token, NOW, "y".repeat(32))).toBeNull();
    expect(readEmailConfirmToken(undefined, NOW, SECRET)).toBeNull();
    expect(readEmailConfirmToken("a.b.c", NOW, SECRET)).toBeNull();
  });
});
