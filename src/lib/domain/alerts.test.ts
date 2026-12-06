import { describe, expect, it } from "vitest";
import {
  alertKeys,
  groupLabel,
  isPilotId,
  languageLabel,
  matchNeededText,
  matchOverdueText,
  onboardingSubmittedText,
  paymentReceivedText,
  pilotId,
  pilotNoFrom,
  pocAlertText,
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

describe("pilotId and pilotNoFrom", () => {
  it("pads to four digits and reads back", () => {
    expect(pilotId(142)).toBe("P-0142");
    expect(pilotId(1)).toBe("P-0001");
    expect(pilotNoFrom("P-0142")).toBe(142);
  });

  it.each([0, -1, 10000, 1.5, Number.NaN])("refuses pilot number %s", (n) => {
    expect(() => pilotId(n)).toThrow("not a pilot number");
  });

  it.each(["P-0000", "P-142", "142", null])("reads no number from %j", (v) => {
    expect(pilotNoFrom(v)).toBeNull();
  });
});

describe("labels", () => {
  it("names the price groups by price", () => {
    expect(groupLabel("A")).toBe("R99");
    expect(groupLabel("B")).toBe("R149");
  });

  it("is English or Afrikaans after the paywall", () => {
    expect(languageLabel("af")).toBe("Afrikaans");
    expect(languageLabel("en")).toBe("English");
    expect(languageLabel("zu")).toBe("English");
    expect(languageLabel(null)).toBe("English");
  });
});

describe("Busi's alert wording", () => {
  it("matching needed", () => {
    expect(matchNeededText("P-0142", "B", "af")).toBe("New member to match with a doctor. P-0142, R149 group, Afrikaans.");
  });

  it("payment on another path", () => {
    expect(paymentReceivedText("P-0142", "A", "diary")).toBe("Payment received. P-0142, R99 group. Chose: daily diary.");
    expect(paymentReceivedText("P-0142", "B", "learn")).toBe("Payment received. P-0142, R149 group. Chose: Menopause 101.");
  });

  it("match overdue", () => {
    expect(matchOverdueText("P-0142")).toBe("Match overdue (48 h). P-0142. Please match today.");
  });

  it("the test alert is the matching alert for P-0001", () => {
    expect(pocAlertText()).toBe("New member to match with a doctor. P-0001, R149 group, English.");
  });

  it.each([
    () => matchNeededText("Thandi, hot flushes", "A", "en"),
    () => paymentReceivedText("thandi@example.test", "A", "diary"),
    () => matchOverdueText("P-0142 score 64"),
  ])("throws rather than send anything that is not a pilot ID", (make) => {
    expect(make).toThrow("not a pilot ID");
  });

  it("refuses the doctor path as 'another path'", () => {
    expect(() => paymentReceivedText("P-0142", "A", "doctor" as never)).toThrow("not another path");
  });

  it("has no em dash", () => {
    for (const text of [matchNeededText("P-0142", "A", "en"), paymentReceivedText("P-0142", "A", "diary"), matchOverdueText("P-0142")]) {
      expect(text).not.toContain("—");
    }
  });
});

describe("onboardingSubmittedText (Stage 7c)", () => {
  it("names the doctor by surname only", () => {
    expect(onboardingSubmittedText("Dlamini")).toBe("A doctor has submitted onboarding. Dr Dlamini.");
    expect(onboardingSubmittedText("Bothé-O'Neill")).toBe("A doctor has submitted onboarding. Dr Bothé-O'Neill.");
    expect(onboardingSubmittedText("Dlamini")).not.toContain("—");
  });

  it("refuses anything that isn't one surname", () => {
    for (const bad of ["", "Naledi Dlamini", "dlamini@example.test", "Dlamini.", "1234", "<b>x</b>"]) {
      expect(() => onboardingSubmittedText(bad), bad).toThrow("not a surname");
    }
  });
});

describe("alertKeys", () => {
  it("keys each alert once per woman", () => {
    expect(alertKeys.matchOverdue("v1")).toBe("match-overdue:v1");
    expect(alertKeys.matchNeeded("v1")).not.toBe(alertKeys.paymentReceived("v1"));
    expect(alertKeys.onboardingSubmitted("d1")).toBe("onboarding-submitted:d1");
  });
});
