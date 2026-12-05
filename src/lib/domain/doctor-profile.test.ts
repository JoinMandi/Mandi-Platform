import { describe, expect, it } from "vitest";
import { doctorFormIssues } from "./doctor-profile";

const ok = { booking_url: null, booking_url_quick: null, appointment_email: null, bio: null };

describe("doctorFormIssues", () => {
  it("allows empty fields and any https booking system", () => {
    expect(doctorFormIssues(ok)).toEqual([]);
    expect(
      doctorFormIssues({ booking_url: "https://calendly.com/a/b", booking_url_quick: "https://book.practice.co.za/q", appointment_email: "dr@practice.co.za", bio: "GP." }),
    ).toEqual([]);
  });
  it("names each problem", () => {
    expect(
      doctorFormIssues({ booking_url: "http://x.com", booking_url_quick: "calendly.com/q", appointment_email: "not an email", bio: "x".repeat(1201) }),
    ).toEqual(["bookingUrl", "bookingUrlQuick", "email", "bio"]);
  });
});
