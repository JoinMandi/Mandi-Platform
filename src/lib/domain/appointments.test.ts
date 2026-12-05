import { describe, expect, it } from "vitest";
import {
  appointmentStart,
  appointmentWhen,
  blanketAgainDay,
  bookingLinkFor,
  endsAt,
  firstAppointment,
  intakeReminderDue,
  isHttpsLink,
  isSoonerReason,
  nextAppointment,
  soonerNote,
  stepForNewAppointment,
  type Appointment,
} from "./appointments";

const at = (iso: string, kind: Appointment["kind"] = "first", status: Appointment["status"] = "booked", id = iso): Appointment => ({
  id,
  kind,
  startsAt: iso,
  status,
});

describe("appointment times", () => {
  it("first appointments run 30 minutes; follow-ups and quick ones 15", () => {
    expect(endsAt(at("2027-01-07T16:00:00.000Z")).toISOString()).toBe("2027-01-07T16:30:00.000Z");
    expect(endsAt(at("2027-01-07T16:00:00.000Z", "follow_up")).toISOString()).toBe("2027-01-07T16:15:00.000Z");
    expect(endsAt(at("2027-01-07T16:00:00.000Z", "quick")).toISOString()).toBe("2027-01-07T16:15:00.000Z");
  });

  it("writes the card's date and times in SAST", () => {
    expect(appointmentWhen(at("2027-01-07T16:00:00.000Z"), "en")).toMatchObject({ date: "Thursday 7 January", from: "18:00", to: "18:30", day: "2027-01-07" });
  });

  it("turns the admin form's SAST date and time into an instant", () => {
    expect(appointmentStart("2027-01-07", "18:00")).toBe("2027-01-07T16:00:00.000Z");
    expect(appointmentStart("2027-02-30", "18:00")).toBeNull();
    expect(appointmentStart("2027-01-07", "25:00")).toBeNull();
    expect(appointmentStart(undefined, "18:00")).toBeNull();
  });

  it("asks for her blanket three days before the follow-up", () => {
    expect(blanketAgainDay("2027-02-18T16:00:00.000Z")).toBe("2027-02-15");
  });
});

describe("next and first appointment", () => {
  const now = new Date("2027-01-07T16:20:00.000Z");
  it("keeps an appointment that has started but not ended", () => {
    expect(nextAppointment([at("2027-01-07T16:00:00.000Z")], now)?.id).toBe("2027-01-07T16:00:00.000Z");
    expect(nextAppointment([at("2027-01-07T16:00:00.000Z", "quick")], now)).toBeNull();
  });
  it("skips anything not booked and picks the soonest", () => {
    const list = [at("2027-03-01T10:00:00.000Z"), at("2027-02-01T10:00:00.000Z", "first", "cancelled"), at("2027-02-15T10:00:00.000Z", "follow_up")];
    expect(nextAppointment(list, now)?.startsAt).toBe("2027-02-15T10:00:00.000Z");
  });
  it("her first appointment ignores cancelled and rescheduled ones", () => {
    const list = [at("2027-01-01T10:00:00.000Z", "first", "rescheduled"), at("2027-01-05T10:00:00.000Z", "first", "attended"), at("2026-12-01T10:00:00.000Z", "quick")];
    expect(firstAppointment(list)?.startsAt).toBe("2027-01-05T10:00:00.000Z");
  });
});

describe("journey", () => {
  it("a first appointment books her once she is matched", () => {
    expect(stepForNewAppointment("first", "matched")).toBe("booked");
    expect(stepForNewAppointment("follow_up", "attended")).toBeNull();
    expect(stepForNewAppointment("first", "paid")).toBeNull();
  });
});

describe("48-hour reminder", () => {
  const a = at("2027-01-07T16:00:00.000Z");
  it("is due inside 48 hours, before the start, when she hasn't answered", () => {
    expect(intakeReminderDue(a, false, new Date("2027-01-05T17:00:00.000Z"))).toBe(true);
    expect(intakeReminderDue(a, false, new Date("2027-01-05T15:00:00.000Z"))).toBe(false);
    expect(intakeReminderDue(a, false, new Date("2027-01-07T16:00:00.000Z"))).toBe(false);
  });
  it("is never due once she answered, or for other kinds", () => {
    expect(intakeReminderDue(a, true, new Date("2027-01-06T16:00:00.000Z"))).toBe(false);
    expect(intakeReminderDue({ ...a, kind: "follow_up" }, false, new Date("2027-01-06T16:00:00.000Z"))).toBe(false);
    expect(intakeReminderDue({ ...a, status: "cancelled" }, false, new Date("2027-01-06T16:00:00.000Z"))).toBe(false);
  });
});

describe("booking links", () => {
  it("accepts any https booking system and nothing else", () => {
    expect(isHttpsLink("https://calendly.com/dr-naledi/first")).toBe(true);
    expect(isHttpsLink("https://book.example-practice.co.za/mandi")).toBe(true);
    expect(isHttpsLink("http://calendly.com/x")).toBe(false);
    expect(isHttpsLink("javascript:alert(1)")).toBe(false);
    expect(isHttpsLink("https://user:pw@calendly.com/x")).toBe(false);
    expect(isHttpsLink("https://localhost/x")).toBe(false);
    expect(isHttpsLink("https://calendly.com/a b")).toBe(false);
    expect(isHttpsLink(`https://calendly.com/${"x".repeat(500)}`)).toBe(false);
  });
  it("adds her pilot ID as a1, keeping the link's own query", () => {
    expect(bookingLinkFor("https://calendly.com/dr-naledi/first?month=2027-01", "P-0142")).toBe(
      "https://calendly.com/dr-naledi/first?month=2027-01&a1=P-0142",
    );
    expect(bookingLinkFor("https://calendly.com/dr-naledi/first", null)).toBe("https://calendly.com/dr-naledi/first");
    expect(bookingLinkFor(null, "P-0142")).toBeNull();
    expect(bookingLinkFor("http://calendly.com/x", "P-0142")).toBeNull();
  });
});

describe("see sooner", () => {
  it("knows the five reasons and trims the note", () => {
    expect(isSoonerReason("bleeding")).toBe(true);
    expect(isSoonerReason("chest")).toBe(false);
    expect(soonerNote("  ")).toBeNull();
    expect(soonerNote(" since Monday ")).toBe("since Monday");
    expect(soonerNote("x".repeat(600))?.length).toBe(500);
  });
});
