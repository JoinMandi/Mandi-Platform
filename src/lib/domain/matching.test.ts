import { describe, expect, it } from "vitest";
import {
  doctorNames,
  DEFAULT_MATCH_OVERDUE_MINUTES,
  matchIsOverdue,
  matchOverdueMinutes,
  meetDoctorParams,
  missingForEmail,
  paidLabel,
  shortLanguages,
  speaksHerLanguage,
  waitIsLong,
  waitingHours,
  waitingLabel,
} from "./matching";
import { fieldIssues } from "./email-fields";
import { TEMPLATE_FIELDS } from "./email-templates";

describe("waiting", () => {
  const paid = new Date("2026-12-16T19:14:00Z");

  it("counts whole hours since she paid", () => {
    expect(waitingHours(paid, new Date("2026-12-17T22:13:59Z"))).toBe(26);
    expect(waitingHours(paid, new Date("2026-12-17T22:14:00Z"))).toBe(27);
    expect(waitingHours(paid, new Date("2026-12-16T18:00:00Z"))).toBe(0);
    expect(waitingLabel(27)).toBe("27 h");
  });

  it("marks a wait over 24 hours", () => {
    expect(waitIsLong(24)).toBe(false);
    expect(waitIsLong(25)).toBe(true);
  });

  it("is overdue from 48 hours", () => {
    expect(matchIsOverdue(paid, new Date("2026-12-18T19:13:59Z"))).toBe(false);
    expect(matchIsOverdue(paid, new Date("2026-12-18T19:14:00Z"))).toBe(true);
  });

  it("is overdue sooner when MATCH_OVERDUE_MINUTES is shorter (staging check 6.4)", () => {
    expect(matchIsOverdue(paid, new Date("2026-12-16T19:18:59Z"), 5)).toBe(false);
    expect(matchIsOverdue(paid, new Date("2026-12-16T19:19:00Z"), 5)).toBe(true);
  });

  it("reads MATCH_OVERDUE_MINUTES: whole minutes 1 to 2880, else 2880", () => {
    expect(DEFAULT_MATCH_OVERDUE_MINUTES).toBe(2880);
    expect(matchOverdueMinutes(undefined)).toBe(2880);
    expect(matchOverdueMinutes("")).toBe(2880);
    expect(matchOverdueMinutes("5")).toBe(5);
    expect(matchOverdueMinutes(" 120 ")).toBe(120);
    expect(matchOverdueMinutes("2880")).toBe(2880);
    for (const bad of ["0", "-5", "2.5", "2881", "4000", "48h", "1e3"]) expect(matchOverdueMinutes(bad)).toBe(2880);
  });

  it("shows when she paid in South African time", () => {
    expect(paidLabel(paid)).toBe("16 Dec 21:14");
    expect(paidLabel(new Date("2026-12-31T22:05:00Z"))).toBe("1 Jan 00:05");
  });
});

describe("doctors", () => {
  it("shortens languages", () => {
    expect(shortLanguages(["English", "Afrikaans"])).toBe("Eng, Afr");
    expect(shortLanguages(["isiXhosa"])).toBe("Xho");
    expect(shortLanguages(null)).toBe("");
  });

  it("knows whether a doctor speaks her language", () => {
    expect(speaksHerLanguage(["English", "Afrikaans"], "af")).toBe(true);
    expect(speaksHerLanguage(["English", "isiXhosa"], "af")).toBe(false);
    expect(speaksHerLanguage(["English"], "en")).toBe(true);
  });

  it("splits the stored name for TP37", () => {
    expect(doctorNames("Dr Sarah van Dyk")).toEqual({ full: "Sarah van Dyk", short: "van Dyk" });
    expect(doctorNames("Dr. Funeka  Bango")).toEqual({ full: "Funeka Bango", short: "Bango" });
    expect(doctorNames("Naidoo")).toEqual({ full: "Naidoo", short: "Naidoo" });
  });
});

describe("meetDoctorParams", () => {
  const doctor = {
    name: "Dr Sarah van Dyk",
    town: "Stellenbosch",
    intro: "I have worked with women in midlife for twelve years. I listen first.",
    languages: ["English", "Afrikaans"],
    fee_from: 650,
    fee_to: 850,
  };
  const url = "https://staging.joinmandi.co.za/my-journey/doctor";

  it("fills TP37's fields, which pass the email field checks", () => {
    const params = meetDoctorParams(doctor, url);
    expect(params).toEqual({
      doctorName: "van Dyk",
      doctorFullName: "Sarah van Dyk",
      town: "Stellenbosch",
      doctorLanguages: "English,Afrikaans",
      doctorIntro: doctor.intro,
      feeFrom: "650",
      feeTo: "850",
      bookingUrl: url,
    });
    expect(fieldIssues(TEMPLATE_FIELDS["meet-doctor"], params, { origin: "https://staging.joinmandi.co.za" })).toEqual([]);
  });

  it("leaves out feeTo when there is one fee", () => {
    expect(meetDoctorParams({ ...doctor, fee_to: null }, url)).not.toHaveProperty("feeTo");
  });

  it("refuses a doctor whose profile is not finished", () => {
    const bare = { ...doctor, town: null, intro: " ", fee_from: null };
    expect(missingForEmail(bare)).toEqual(["town", "intro", "fee"]);
    expect(() => meetDoctorParams(bare, url)).toThrow("doctor profile incomplete: town, intro, fee");
  });
});
