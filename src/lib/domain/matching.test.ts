import { describe, expect, it } from "vitest";
import {
  doctorNames,
  matchIsOverdue,
  meetDoctorParams,
  missingForEmail,
  paidLabel,
  shortLanguages,
  signerName,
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

describe("signerName", () => {
  it.each([
    ["hermi@joinmandi.com", "Hermi"],
    ["busi.dlamini@joinmandi.com", "Busi"],
    ["EVELIEN@joinmandi.com", "Evelien"],
  ])("%s → %s", (email, name) => {
    expect(signerName(email)).toBe(name);
  });

  it.each([null, "", "dev1@joinmandi.com", "x@joinmandi.com"])("gives no name for %j", (email) => {
    expect(signerName(email)).toBeNull();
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
  const url = "https://staging.joinmandi.co.za/my-doctor/book";

  it("fills TP37's fields, which pass the email field checks", () => {
    const params = meetDoctorParams(doctor, "Hermi", url);
    expect(params).toEqual({
      doctorName: "van Dyk",
      doctorFullName: "Sarah van Dyk",
      town: "Stellenbosch",
      doctorLanguages: "English,Afrikaans",
      doctorIntro: doctor.intro,
      feeFrom: "650",
      feeTo: "850",
      bookingUrl: url,
      signedBy: "Hermi",
    });
    expect(fieldIssues(TEMPLATE_FIELDS["meet-doctor"], params, { origin: "https://staging.joinmandi.co.za" })).toEqual([]);
  });

  it("leaves out feeTo when there is one fee", () => {
    expect(meetDoctorParams({ ...doctor, fee_to: null }, "Hermi", url)).not.toHaveProperty("feeTo");
  });

  it("refuses a doctor whose profile is not finished", () => {
    const bare = { ...doctor, town: null, intro: " ", fee_from: null };
    expect(missingForEmail(bare)).toEqual(["town", "intro", "fee"]);
    expect(() => meetDoctorParams(bare, "Hermi", url)).toThrow("doctor profile incomplete: town, intro, fee");
  });
});
