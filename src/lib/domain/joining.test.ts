import { describe, expect, it } from "vitest";
import {
  canonicalAnswers,
  deviceRuns,
  followUpChoice,
  isPaidReason,
  joiningLanguage,
  normaliseSaCellphone,
  pathAfterJoining,
  whatsAppLink,
  whatsAppNumber,
} from "./joining";

/** Q6 is the first scale question; sanitiseAnswers needs at least one scale answer. */
const RUN = { 1: 52, 6: 2, 7: 3 };

describe("pathAfterJoining", () => {
  it("asks C3 on the doctor path, then goes to today's diary or lesson one", () => {
    expect(pathAfterJoining("doctor")).toBe("/join/share");
    expect(pathAfterJoining("diary")).toBe("/my-journey/diary");
    expect(pathAfterJoining("learn")).toBe("/my-journey/learn#lesson-1");
    expect(pathAfterJoining(null)).toBe("/my-journey");
  });

  it("knows the three reasons only", () => {
    expect(isPaidReason("doctor")).toBe(true);
    expect(isPaidReason("Doctor")).toBe(false);
    expect(isPaidReason(undefined)).toBe(false);
  });
});

describe("joiningLanguage", () => {
  it("is Afrikaans or English after the paywall", () => {
    expect(joiningLanguage("af")).toBe("af");
    expect(joiningLanguage("af-ZA")).toBe("af");
    expect(joiningLanguage("zu")).toBe("en");
    expect(joiningLanguage("xh")).toBe("en");
    expect(joiningLanguage(null)).toBe("en");
  });
});

describe("normaliseSaCellphone", () => {
  it("turns the ways people write a cellphone into +27", () => {
    expect(normaliseSaCellphone("082 000 0000")).toBe("+27820000000");
    expect(normaliseSaCellphone("+27 82 000 0000")).toBe("+27820000000");
    expect(normaliseSaCellphone("27720001111")).toBe("+27720001111");
    expect(normaliseSaCellphone("(061) 234-5678")).toBe("+27612345678");
  });

  it("is null when empty and false when it isn't a cellphone", () => {
    expect(normaliseSaCellphone("")).toBeNull();
    expect(normaliseSaCellphone("   ")).toBeNull();
    expect(normaliseSaCellphone(undefined)).toBeNull();
    expect(normaliseSaCellphone("021 000 0000")).toBe(false); // a landline
    expect(normaliseSaCellphone("082 000")).toBe(false);
    expect(normaliseSaCellphone("call me")).toBe(false);
    expect(normaliseSaCellphone(42)).toBe(false);
  });
});

describe("followUpChoice", () => {
  it("records email for check-ins and WhatsApp only with a cellphone", () => {
    expect(followUpChoice({ checkIns: true, whatsapp: false, phone: "" })).toEqual({
      ok: true,
      channels: ["email"],
      phone: null,
    });
    expect(followUpChoice({ checkIns: true, whatsapp: true, phone: "0820000000" })).toEqual({
      ok: true,
      channels: ["email", "whatsapp"],
      phone: "+27820000000",
    });
    expect(followUpChoice({ checkIns: false, whatsapp: true, phone: "" })).toEqual({
      ok: false,
      error: "whatsappPhone",
    });
  });

  it("keeps a cellphone without WhatsApp, and refuses one that isn't valid", () => {
    expect(followUpChoice({ checkIns: false, whatsapp: false, phone: "0820000000" })).toEqual({
      ok: true,
      channels: [],
      phone: "+27820000000",
    });
    expect(followUpChoice({ checkIns: true, whatsapp: false, phone: "abc" })).toEqual({ ok: false, error: "phone" });
  });
});

describe("deviceRuns", () => {
  it("keeps the runs the questionnaire recognises, once each", () => {
    const runs = deviceRuns([
      { answers: RUN, completedAt: "2026-11-20T10:00:00.000Z" },
      { answers: { ...RUN } },
      { answers: { 6: 1 }, completedAt: "nonsense" },
    ]);
    expect(runs).toHaveLength(2);
    expect(runs[0].completedAt).toBe("2026-11-20T10:00:00.000Z");
    expect(runs[1]).toEqual({ answers: { 6: 1 }, completedAt: null });
  });

  it("drops anything that isn't a run", () => {
    expect(deviceRuns(null)).toEqual([]);
    expect(deviceRuns("runs")).toEqual([]);
    expect(deviceRuns([null, 3, { answers: { 999: 1 } }, { answers: [] }])).toEqual([]);
  });

  it("refuses a completion date in the future", () => {
    expect(deviceRuns([{ answers: RUN, completedAt: "2999-01-01T00:00:00Z" }])[0].completedAt).toBeNull();
  });

  it("takes at most five", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ answers: { 6: i % 4, 1: 40 + i } }));
    expect(deviceRuns(many)).toHaveLength(5);
  });

  it("orders answers the same way whatever order they came in", () => {
    expect(canonicalAnswers({ 7: 1, 6: 2 })).toBe(canonicalAnswers({ 6: 2, 7: 1 }));
  });
});

describe("Hermi's WhatsApp", () => {
  it("reads the server setting, or shows nothing", () => {
    expect(whatsAppNumber("+27 82 000 0000")).toBe("+27820000000");
    expect(whatsAppNumber("0820000000")).toBe("+27820000000");
    expect(whatsAppNumber(undefined)).toBeNull();
    expect(whatsAppNumber("")).toBeNull();
    expect(whatsAppNumber("TBC")).toBeNull();
  });

  it("opens a chat with the first message typed in", () => {
    expect(whatsAppLink("+27820000000", "Hello Hermi, it's me & I joined")).toBe(
      "https://wa.me/27820000000?text=Hello%20Hermi%2C%20it's%20me%20%26%20I%20joined",
    );
  });
});
