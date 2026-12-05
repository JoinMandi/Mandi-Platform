import { describe, expect, it } from "vitest";
import {
  answerBy,
  canWithdraw,
  checkinChannels,
  doctorShortName,
  hasActiveConsent,
  informationOfficerAddress,
  membershipPrice,
  myDoctorRow,
  needsDataRequestAlert,
  privacyRows,
  requestDetails,
  stageCard,
  type ConsentEvent,
} from "./member";

describe("the stage card (TP24)", () => {
  it("is 'finding your doctor' on the doctor path until she is matched", () => {
    expect(stageCard({ paidReason: "doctor", step: "paid", doctor: null })).toEqual({ kind: "finding" });
  });

  it("names her doctor once matched", () => {
    expect(stageCard({ paidReason: "doctor", step: "matched", doctor: { name: "Dr Naledi", town: "Paarl" } })).toEqual({
      kind: "matched",
      doctor: "Dr Naledi",
      town: "Paarl",
    });
  });

  it("follows her appointments: first, follow-up, then her doctor", () => {
    const doctor = { name: "Dr Naledi", town: "Paarl" };
    const now = new Date("2027-01-07T10:00:00.000Z");
    const first = { id: "a", kind: "first" as const, startsAt: "2027-01-07T16:00:00.000Z", status: "booked" as const };
    const base = { paidReason: "doctor" as const, step: "booked" as const, doctor, now };
    expect(stageCard({ ...base, appointments: [first], intakeSent: false })).toEqual({
      kind: "appointment",
      doctor: "Dr Naledi",
      town: "Paarl",
      appointment: first,
      intakeDone: false,
    });
    expect(stageCard({ ...base, appointments: [first], intakeSent: true })).toMatchObject({ kind: "appointment", intakeDone: true });
    const quick = { ...first, id: "q", kind: "quick" as const };
    expect(stageCard({ ...base, appointments: [quick] })).toMatchObject({ kind: "appointment", intakeDone: null });
    const attended = { ...first, status: "attended" as const };
    const followUp = { id: "f", kind: "follow_up" as const, startsAt: "2027-02-18T16:00:00.000Z", status: "booked" as const };
    expect(stageCard({ ...base, step: "attended", appointments: [attended, followUp] })).toMatchObject({ kind: "followUp", appointment: followUp });
    expect(stageCard({ ...base, step: "attended", appointments: [attended] })).toEqual({ kind: "doctor", doctor: "Dr Naledi", town: "Paarl" });
  });

  it("is not there for the diary or Menopause 101", () => {
    expect(stageCard({ paidReason: "diary", step: "paid", doctor: null })).toBeNull();
    expect(stageCard({ paidReason: "learn", step: "matched", doctor: { name: "x", town: null } })).toBeNull();
    expect(stageCard({ paidReason: null, step: "paid", doctor: null })).toBeNull();
  });

  it("writes the doctor as Dr and her first name", () => {
    expect(doctorShortName("Naledi Dlamini")).toBe("Dr Naledi");
    expect(doctorShortName("Dr. Renscha Smit")).toBe("Dr Renscha");
  });
});

describe("Me (TP64b)", () => {
  it("shows R99 or R149 a month", () => {
    expect(membershipPrice("A")).toBe("R99");
    expect(membershipPrice("B")).toBe("R149");
    expect(membershipPrice(null)).toBeNull();
  });

  it("leaves My doctor out when she didn't choose a doctor", () => {
    expect(myDoctorRow(null)).toBeNull();
    expect(myDoctorRow({ kind: "finding" })).toEqual({ kind: "matching" });
    expect(myDoctorRow({ kind: "matched", doctor: "Dr Naledi", town: null })).toEqual({ kind: "doctor", name: "Dr Naledi" });
  });
});

const at = (d: string) => `${d}T08:00:00Z`;
const events: ConsentEvent[] = [
  { code: "C1", action: "granted", at: at("2026-12-14"), channels: null },
  { code: "C6", action: "granted", at: at("2026-12-14"), channels: null },
  { code: "C2", action: "granted", at: at("2026-12-16"), channels: null },
  { code: "C5", action: "granted", at: at("2026-12-16"), channels: ["email", "whatsapp"] },
  { code: "C3", action: "granted", at: at("2026-12-16"), channels: null },
];

describe("My privacy (TP63)", () => {
  it("lists every consent she gave, in the board's order", () => {
    const rows = privacyRows(events, { doctorPath: true });
    expect(rows.map((r) => [r.code, r.action])).toEqual([
      ["C1", "withdraw"],
      ["C6", "withdraw"],
      ["C2", "withdraw"],
      ["C3", "withdraw"],
      ["C4", "required"],
      ["C5", "change"],
    ]);
    expect(rows[0].givenAt).toBe(at("2026-12-14"));
  });

  it("shows the voice recording only on the doctor path", () => {
    expect(privacyRows(events, { doctorPath: false }).some((r) => r.code === "C4")).toBe(false);
  });

  it("drops a consent once she withdraws it", () => {
    const withdrawn = [...events, { code: "C3" as const, action: "withdrawn" as const, at: at("2026-12-20"), channels: null }];
    expect(privacyRows(withdrawn, { doctorPath: true }).some((r) => r.code === "C3")).toBe(false);
    expect(hasActiveConsent(withdrawn, "C3")).toBe(false);
    expect(hasActiveConsent(events, "C3")).toBe(true);
  });

  it("stops check-in contact when C5 is withdrawn", () => {
    expect(checkinChannels(events)).toEqual(["email", "whatsapp"]);
    expect(checkinChannels([...events, { code: "C5", action: "withdrawn", at: at("2026-12-20"), channels: null }])).toEqual([]);
  });

  it("withdraws C1, C2, C3, C5 and C6, never the voice recording", () => {
    expect(["C1", "C2", "C3", "C5", "C6"].every(canWithdraw)).toBe(true);
    expect(canWithdraw("C4")).toBe(false);
    expect(canWithdraw("C9")).toBe(false);
  });
});

describe("Ask for your data (TP72)", () => {
  it("keeps her words only for a correction or an objection", () => {
    expect(requestDetails("correct", "  My age is wrong ")).toBe("My age is wrong");
    expect(requestDetails("copy", "anything")).toBeNull();
    expect(requestDetails("object", "   ")).toBeNull();
  });

  it("alerts the team at 25 days open, and answers within 30", () => {
    expect(needsDataRequestAlert("2026-12-14", "2027-01-07")).toBe(false);
    expect(needsDataRequestAlert("2026-12-14", "2027-01-08")).toBe(true);
    expect(answerBy("2026-12-14")).toBe("2027-01-13");
  });

  it("takes the information officer's address from one plain address", () => {
    expect(informationOfficerAddress(" privacy@joinmandi.com ")).toBe("privacy@joinmandi.com");
    expect(informationOfficerAddress("a@b.co, c@d.co")).toBeNull();
    expect(informationOfficerAddress(undefined)).toBeNull();
  });
});
