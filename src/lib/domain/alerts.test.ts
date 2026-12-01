import { describe, expect, it } from "vitest";
import {
  alertKey,
  DEFAULT_MATCH_OVERDUE_MINUTES,
  isPilotId,
  matchOverdueMinutes,
  matchNeededText,
  matchOverdueText,
  paymentReceivedText,
  pilotId,
  pilotNumberFrom,
  POC_PILOT_ID,
} from "./alerts";

describe("isPilotId", () => {
  it.each(["P-0001", "P-0142", "P-9999"])("accepts %s", (id) => {
    expect(isPilotId(id)).toBe(true);
  });

  it.each(["", "P-1", "P-00001", "p-0001", "P0001", " P-0001", "P-0001\n", "her@example.test", 1, null])(
    "refuses %j",
    (id) => {
      expect(isPilotId(id)).toBe(false);
    },
  );
});

describe("pilotId / pilotNumberFrom", () => {
  it("formats a pilot number with four digits", () => {
    expect(pilotId(1)).toBe("P-0001");
    expect(pilotId(142)).toBe("P-0142");
    expect(pilotId(9999)).toBe("P-9999");
  });

  it.each([0, -1, 10000, 1.5, Number.NaN])("refuses %s", (n) => {
    expect(() => pilotId(n)).toThrow("not a pilot number");
  });

  it("reads a pilot ID back, or null", () => {
    expect(pilotNumberFrom("P-0142")).toBe(142);
    expect(pilotNumberFrom("P-142")).toBeNull();
    expect(pilotNumberFrom("'; drop table")).toBeNull();
  });
});

// Busi's wording (30 Nov), word for word.
describe("the three #pilot-alerts sentences", () => {
  it("match needed: pilot ID, price group, language", () => {
    expect(matchNeededText("P-0142", "B", "af")).toBe("New member to match with a doctor. P-0142, R149 group, Afrikaans.");
    expect(matchNeededText(POC_PILOT_ID, "A", "en")).toBe("New member to match with a doctor. P-0001, R99 group, English.");
  });

  it("payment received on another path: pilot ID, group, what she chose", () => {
    expect(paymentReceivedText("P-0142", "A", "diary")).toBe("Payment received. P-0142, R99 group. Chose: daily diary.");
    expect(paymentReceivedText("P-0142", "B", "learn")).toBe("Payment received. P-0142, R149 group. Chose: Menopause 101.");
  });

  it("match overdue", () => {
    expect(matchOverdueText("P-0142")).toBe("Match overdue (48 h). P-0142. Please match today.");
  });

  it("throws rather than send anything that is not a pilot ID", () => {
    expect(() => matchNeededText("Thandi, hot flushes", "A", "en")).toThrow("not a pilot ID");
    expect(() => paymentReceivedText("her@example.test", "A", "diary")).toThrow("not a pilot ID");
    expect(() => matchOverdueText("P-1")).toThrow("not a pilot ID");
  });

  it("has no em dash", () => {
    for (const text of [
      matchNeededText("P-0142", "A", "en"),
      paymentReceivedText("P-0142", "A", "learn"),
      matchOverdueText("P-0142"),
    ]) {
      expect(text).not.toContain("—");
    }
  });
});

describe("alertKey", () => {
  it("is one key per woman per kind", () => {
    expect(alertKey("match-overdue", "v-1")).toBe("match-overdue:v-1");
    expect(alertKey("match-needed", "v-1")).not.toBe(alertKey("match-overdue", "v-1"));
  });
});

describe("matchOverdueMinutes", () => {
  it("is 48 hours unless set", () => {
    expect(DEFAULT_MATCH_OVERDUE_MINUTES).toBe(2880);
    expect(matchOverdueMinutes(undefined)).toBe(2880);
    expect(matchOverdueMinutes("")).toBe(2880);
  });

  it("takes a shorter whole number of minutes, for staging", () => {
    expect(matchOverdueMinutes("5")).toBe(5);
    expect(matchOverdueMinutes(" 120 ")).toBe(120);
  });

  it.each(["0", "-5", "2.5", "4000", "48h", "1e3"])("falls back to 48 hours for %j", (v) => {
    expect(matchOverdueMinutes(v)).toBe(2880);
  });
});
