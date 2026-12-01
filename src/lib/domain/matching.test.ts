import { describe, expect, it } from "vitest";
import { assertFields } from "./email-fields";
import { TEMPLATE_FIELDS } from "./email-templates";
import {
  cleanDoctorDetails,
  doctorGaps,
  doctorNames,
  hoursWaiting,
  inMatchingQueue,
  languageLabel,
  meetDoctorKey,
  meetDoctorParams,
  paidLabel,
  shortLanguages,
} from "./matching";

const origin = "https://staging.joinmandi.co.za";
const doctor = {
  name: "Dr Sarah van Dyk",
  town: "Stellenbosch",
  intro: "I have listened to women in midlife for twenty years. Come as you are.",
  languages: ["English", "Afrikaans"],
  fee_from_rand: 650,
  fee_to_rand: 850,
};

describe("inMatchingQueue", () => {
  it("needs all three: paid, See a doctor, C3 given", () => {
    expect(inMatchingQueue({ step: "paid", paidReason: "doctor", c3Granted: true })).toBe(true);
    expect(inMatchingQueue({ step: "paid", paidReason: "diary", c3Granted: true })).toBe(false);
    expect(inMatchingQueue({ step: "paid", paidReason: "doctor", c3Granted: false })).toBe(false);
    expect(inMatchingQueue({ step: "matched", paidReason: "doctor", c3Granted: true })).toBe(false);
    expect(inMatchingQueue({ step: "paid", paidReason: null, c3Granted: true })).toBe(false);
  });
});

describe("queue labels", () => {
  it("shows when she paid in South African time", () => {
    expect(paidLabel(new Date("2026-12-16T19:14:00Z"))).toBe("16 Dec 21:14");
    expect(paidLabel(new Date("2026-12-31T22:05:00Z"))).toBe("1 Jan 00:05");
  });

  it("counts whole hours waiting, never below 0", () => {
    const paid = new Date("2026-12-16T19:14:00Z");
    expect(hoursWaiting(paid, new Date("2026-12-17T22:13:00Z"))).toBe(26);
    expect(hoursWaiting(paid, new Date("2026-12-16T19:00:00Z"))).toBe(0);
  });

  it("names her language and the doctor's languages", () => {
    expect(languageLabel("af")).toBe("Afrikaans");
    expect(languageLabel(null)).toBe("English");
    expect(shortLanguages(["English", "Afrikaans"])).toBe("Eng, Afr");
    expect(shortLanguages(["isiXhosa"])).toBe("Xho");
    expect(shortLanguages(null)).toBe("");
  });
});

describe("doctorNames", () => {
  it.each([
    ["Dr Sarah van Dyk", "Sarah van Dyk", "van Dyk"],
    ["Dr. Funeka Bango", "Funeka Bango", "Bango"],
    ["Mokoena", "Mokoena", "Mokoena"],
  ])("%s", (name, full, short) => {
    expect(doctorNames(name)).toEqual({ full, short });
  });
});

describe("meetDoctorParams", () => {
  it("passes the email's own field checks", () => {
    const params = meetDoctorParams(doctor, origin);
    expect(params).toEqual({
      doctorName: "van Dyk",
      doctorFullName: "Sarah van Dyk",
      town: "Stellenbosch",
      doctorLanguages: "English,Afrikaans",
      doctorIntro: doctor.intro,
      feeFrom: "650",
      feeTo: "850",
      bookingUrl: `${origin}/my-doctor/recording`,
    });
    expect(() => assertFields(TEMPLATE_FIELDS["meet-doctor"], params, { origin })).not.toThrow();
  });

  it("leaves feeTo out when it is the same fee", () => {
    expect(meetDoctorParams({ ...doctor, fee_to_rand: 650 }, origin)).not.toHaveProperty("feeTo");
  });

  it("refuses a doctor without town, intro, fee or languages", () => {
    const bare = { ...doctor, town: " ", intro: null, fee_from_rand: null, languages: [] };
    expect(doctorGaps(bare)).toEqual(["town", "intro", "fee", "languages"]);
    expect(() => meetDoctorParams(bare, origin)).toThrow("doctor profile incomplete");
    expect(doctorGaps(doctor)).toEqual([]);
  });

  it("is keyed once per woman", () => {
    expect(meetDoctorKey("v-1")).toBe("meet-doctor:v-1");
  });
});

describe("cleanDoctorDetails", () => {
  it("trims, empties to null, and keeps fees as whole rand", () => {
    expect(cleanDoctorDetails({ town: "  Stellenbosch ", intro: " ", fee_from_rand: "650", fee_to_rand: "850" })).toEqual({
      town: "Stellenbosch",
      intro: null,
      fee_from_rand: 650,
      fee_to_rand: 850,
    });
  });

  it("drops a fee that is not whole rand, and a 'to' below 'from'", () => {
    expect(cleanDoctorDetails({ fee_from_rand: "R650", fee_to_rand: 500 })).toMatchObject({ fee_from_rand: null, fee_to_rand: null });
    expect(cleanDoctorDetails({ fee_from_rand: 650, fee_to_rand: 500 })).toMatchObject({ fee_from_rand: 650, fee_to_rand: null });
    expect(cleanDoctorDetails({ fee_from_rand: 650.5 })).toMatchObject({ fee_from_rand: null });
  });
});
