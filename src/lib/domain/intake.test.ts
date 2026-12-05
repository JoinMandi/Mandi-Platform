import { describe, expect, it } from "vitest";
import { emptyIntake, intakeEditable, isIntakeEmpty, MAX_MEDICINES, sanitiseIntake } from "./intake";

describe("sanitiseIntake", () => {
  it("never throws and starts empty", () => {
    for (const raw of [null, undefined, 3, "x", [], {}]) expect(sanitiseIntake(raw)).toEqual(emptyIntake());
    expect(isIntakeEmpty(sanitiseIntake({}))).toBe(true);
  });

  it("keeps known choices only, and None gives way to the others", () => {
    const a = sanitiseIntake({ hormones: ["none", "hrt_now", "bogus"], family: ["stroke", "x"] });
    expect(a.hormones).toEqual(["hrt_now"]);
    expect(a.family).toEqual(["stroke"]);
    expect(sanitiseIntake({ hormones: ["none"] }).hormones).toEqual(["none"]);
  });

  it("keeps filled medicine rows, up to the limit", () => {
    const meds = Array.from({ length: 20 }, (_, i) => ({ name: `M${i}`, dose: "", often: "" }));
    const a = sanitiseIntake({ medicines: [{ name: "", dose: "", often: "" }, ...meds] });
    expect(a.medicines).toHaveLength(MAX_MEDICINES - 1);
    expect(a.medicines[0]).toEqual({ name: "M0", dose: "", often: "" });
  });

  it("keeps real years only", () => {
    expect(sanitiseIntake({ lastTests: { pap: "2024", mammogram: "24", bone_scan: "1900", blood_pressure: "2025x" } }).lastTests).toEqual({ pap: "2024" });
  });

  it("I'll pay myself clears the medical aid", () => {
    const a = sanitiseIntake({ medicalAid: "Discovery", selfPay: true });
    expect(a).toMatchObject({ selfPay: true, medicalAid: "" });
    expect(isIntakeEmpty(a)).toBe(false);
  });

  it("trims and caps text", () => {
    expect(sanitiseIntake({ goingOn: `  ${"a".repeat(1200)}` }).goingOn).toHaveLength(1000);
  });
});

describe("intakeEditable", () => {
  it("is open until her first appointment starts", () => {
    const now = new Date("2027-01-07T15:59:00.000Z");
    expect(intakeEditable(null, now)).toBe(true);
    expect(intakeEditable("2027-01-07T16:00:00.000Z", now)).toBe(true);
    expect(intakeEditable("2027-01-07T16:00:00.000Z", new Date("2027-01-07T16:00:00.000Z"))).toBe(false);
  });

  it("keeps her doctor's extra questions only (7c)", () => {
    const raw = { extra: { smoking: { choice: "no" }, liver_disease: { choice: "yes" } } };
    expect(sanitiseIntake(raw).extra).toEqual({});
    expect(sanitiseIntake(raw, ["smoking"]).extra).toEqual({ smoking: { choice: "no" } });
    expect(isIntakeEmpty(sanitiseIntake(raw, ["smoking"]))).toBe(false);
  });
});
