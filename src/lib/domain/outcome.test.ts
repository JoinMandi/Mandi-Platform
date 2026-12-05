import { describe, expect, it } from "vitest";
import { appointmentStatusFor, canSendOutcome, journeyStepFor, sanitiseOutcome } from "./outcome";

const now = new Date("2027-01-07T17:00:00.000Z");

describe("the outcome form", () => {
  it("can't be sent without attendance and the six-week follow-up", () => {
    expect(canSendOutcome({ attended: "yes" })).toBe(false);
    expect(canSendOutcome({ attended: "yes", followUpDay: "2027-02-18" })).toBe(false);
    expect(canSendOutcome({ followUpDay: "2027-02-18", followUpTime: "18:00" })).toBe(false);
    expect(canSendOutcome({ attended: "yes", followUpDay: "2027-02-18", followUpTime: "18:00" })).toBe(true);
  });

  it("refuses a missing or past follow-up", () => {
    expect(sanitiseOutcome({ attended: "yes" }, now)).toEqual({ ok: false, error: "followUp" });
    expect(sanitiseOutcome({ followUpDay: "2027-02-18", followUpTime: "18:00" }, now)).toEqual({ ok: false, error: "attended" });
    expect(sanitiseOutcome({ attended: "yes", followUpDay: "2027-01-07", followUpTime: "18:00" }, now)).toEqual({ ok: false, error: "followUpPast" });
  });

  it("cleans the rest of the form", () => {
    const r = sanitiseOutcome(
      {
        attended: "no_show",
        readSummary: "maybe",
        changed: ["nothing", "tests_requested", "bogus"],
        treatments: [
          { treatment: " Oestrogen gel ", frequency: "nightly", startsOn: "2027-01-08" },
          { treatment: "", frequency: "daily" },
          { treatment: "Other thing", frequency: "weekly", startsOn: "soon" },
        ],
        followUpDay: "2027-02-18",
        followUpTime: "18:00",
        referredTo: "none",
        feeRand: "650",
        usefulness: 9,
      },
      now,
    );
    expect(r).toEqual({
      ok: true,
      value: {
        attended: "no_show",
        readSummary: null,
        changed: ["tests_requested"],
        treatments: [
          { treatment: "Oestrogen gel", frequency: "nightly", startsOn: "2027-01-08" },
          { treatment: "Other thing", frequency: "other", startsOn: null },
        ],
        followUpAt: "2027-02-18T16:00:00.000Z",
        referredTo: "none",
        feeRand: 650,
        usefulness: null,
      },
    });
  });

  it("moves the appointment and her journey", () => {
    expect(appointmentStatusFor("yes")).toBe("attended");
    expect(appointmentStatusFor("rescheduled")).toBe("rescheduled");
    expect(journeyStepFor("yes")).toBe("attended");
    expect(journeyStepFor("no_show")).toBe("no_show");
    expect(journeyStepFor("rescheduled")).toBe("booked");
  });
});
