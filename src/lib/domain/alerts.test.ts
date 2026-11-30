import { describe, expect, it } from "vitest";
import { isPilotId, matchingNeededText, paymentReceivedText, POC_PILOT_ID } from "./alerts";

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

describe("paymentReceivedText", () => {
  it("names the pilot ID only", () => {
    expect(paymentReceivedText(POC_PILOT_ID)).toBe("Payment received, P-0001");
  });

  it("throws rather than send anything that is not a pilot ID", () => {
    expect(() => paymentReceivedText("Thandi, hot flushes")).toThrow("not a pilot ID");
  });

  it("has no em dash", () => {
    expect(paymentReceivedText("P-0142")).not.toContain("—");
  });
});

describe("matchingNeededText", () => {
  it("names the pilot ID only", () => {
    expect(matchingNeededText(POC_PILOT_ID)).toBe("New member to match with a doctor, P-0001");
  });

  it("throws rather than send anything that is not a pilot ID", () => {
    expect(() => matchingNeededText("Thandi, hot flushes")).toThrow("not a pilot ID");
  });

  it("has no em dash", () => {
    expect(matchingNeededText("P-0142")).not.toContain("—");
  });
});
