import { describe, expect, it } from "vitest";
import { qrSvgPath } from "./qr";

describe("qrSvgPath", () => {
  it("draws an otpauth link as one SVG path with a quiet zone", () => {
    const link =
      "otpauth://totp/Mandi:busi%40joinmandi.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Mandi&algorithm=SHA1&digits=6&period=30";
    const { size, path } = qrSvgPath(link);
    // Version n is 17 + 4n modules wide, plus 4 quiet modules each side.
    expect((size - 8 - 17) % 4).toBe(0);
    expect(path.startsWith("M")).toBe(true);
    // Top-left finder pattern: its corner module is dark, at (4, 4).
    expect(path).toContain("M4 4h1v1h-1z");
    // Only path commands and numbers: nothing from the link itself.
    expect(path).toMatch(/^[Mhvz0-9 -]+$/);
  });
});
