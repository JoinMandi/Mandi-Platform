import { describe, expect, it } from "vitest";
import {
  agreementTimes,
  allAgreed,
  currentSection,
  doctorSurname,
  showsClaimsLine,
  liveAllowed,
  onboardingLinkExpiry,
  onboardingPill,
  photoCheck,
  randAmount,
  sanitiseAbout,
  sanitiseAgreements,
  sanitiseAppointments,
  sanitiseBefore,
  sanitiseFees,
  sanitiseSection,
  statusAfterSave,
  withSectionDone,
} from "./doctor-onboarding";

describe("about you", () => {
  it("keeps known languages only and trims", () => {
    const r = sanitiseAbout({ name: "  Dr Naledi  Dlamini ", town: "Stellenbosch", hpcsa: "MP 0123456", languages: ["English", "Klingon", "Sepedi"], bio: " Hello " });
    expect(r).toEqual({
      ok: true,
      section: "about",
      value: { name: "Dr Naledi Dlamini", practiceName: "", town: "Stellenbosch", hpcsa: "MP 0123456", languages: ["English", "Sepedi"], bio: "Hello" },
    });
  });

  it("refuses a bio over 400 characters and an odd HPCSA number", () => {
    const r = sanitiseAbout({ bio: "x".repeat(401), hpcsa: "<script>" });
    expect(r).toEqual({ ok: false, issues: ["hpcsa", "bio"] });
  });

  it("allows every field empty: nothing is required until Submit", () => {
    expect(sanitiseAbout({}).ok).toBe(true);
    expect(sanitiseAppointments({}).ok).toBe(true);
    expect(sanitiseFees({}).ok).toBe(true);
    expect(sanitiseBefore({}).ok).toBe(true);
  });
});

describe("appointments", () => {
  it("keeps her own links only with her own booking page, https only", () => {
    const own = sanitiseAppointments({ bookingMode: "own", bookingUrl: "https://book.example.co.za/30", bookingUrlQuick: "" });
    expect(own.ok && own.value.bookingUrl).toBe("https://book.example.co.za/30");
    const mandi = sanitiseAppointments({ bookingMode: "mandi", bookingUrl: "https://book.example.co.za/30" });
    expect(mandi.ok && mandi.value.bookingUrl).toBe("");
    expect(sanitiseAppointments({ bookingMode: "own", bookingUrl: "http://plain.example.com" })).toEqual({ ok: false, issues: ["bookingUrl"] });
  });

  it("keeps the other platform's name only with Another platform", () => {
    const r = sanitiseAppointments({ video: "teams", videoOther: "Zoom", hours: ["saturdays", "nights"] });
    expect(r.ok && r.value).toMatchObject({ video: "teams", videoOther: "", hours: ["saturdays"] });
  });
});

describe("fees", () => {
  it("reads rand amounts", () => {
    expect(randAmount("R 650")).toBe(650);
    expect(randAmount("1,200")).toBe(1200);
    expect(randAmount("")).toBeNull();
    expect(randAmount("six hundred")).toBeUndefined();
    expect(randAmount("25000")).toBeUndefined();
  });

  it("refuses an amount that isn't one", () => {
    expect(sanitiseFees({ feeFirst: "abc" })).toEqual({ ok: false, issues: ["fee"] });
    expect(sanitiseFees({ feeFirst: "650", claimsHelp: "no" })).toEqual({
      ok: true,
      section: "fees",
      value: { feeFirst: 650, feeFollowUp: null, feeQuick: null, claimsHelp: false },
    });
  });
});

describe("before the consultation", () => {
  it("keeps known extra questions in the content list's order", () => {
    const r = sanitiseBefore({ extras: ["smoking", "made_up", "womb_ovaries_removed"], note: " Ask about sleep " });
    expect(r.ok && r.value).toEqual({ extras: ["womb_ovaries_removed", "smoking"], note: "Ask about sleep" });
  });
});

describe("agreements", () => {
  it("keeps the first tick's time, stamps new ticks, clears unticked", () => {
    const now = new Date("2026-12-06T08:00:00Z");
    const ticked = sanitiseAgreements({ recording: true, cover: "on", training: false });
    expect(ticked.ok).toBe(true);
    const times = agreementTimes(
      ticked.ok ? ticked.value : ({} as never),
      { recording: "2026-12-01T08:00:00.000Z", cover: null, training: "2026-12-01T08:00:00.000Z", notes: null },
      now,
    );
    expect(times).toEqual({ recording: "2026-12-01T08:00:00.000Z", cover: now.toISOString(), training: null, notes: null });
    expect(allAgreed(times)).toBe(false);
    expect(allAgreed({ recording: "a", cover: "b", training: "c", notes: "d" })).toBe(true);
  });
});

describe("status and progress", () => {
  it("moves Sent to Started on a save, keeps Submitted", () => {
    expect(statusAfterSave("sent")).toBe("started");
    expect(statusAfterSave("submitted")).toBe("submitted");
  });

  it("tracks done sections in order and highlights the first not done", () => {
    expect(withSectionDone(["fees"], "about")).toEqual(["about", "fees"]);
    expect(currentSection(["about", "fees"])).toBe("appointments");
    expect(currentSection(["about", "appointments", "fees", "before", "agreements"])).toBe("agreements");
  });

  it("shows Live once published, otherwise the stored status", () => {
    expect(onboardingPill(true, "started")).toBe("live");
    expect(onboardingPill(false, null)).toBe("not_sent");
    expect(onboardingPill(false, "submitted")).toBe("submitted");
  });

  it("refuses Live until she has submitted, leaves a live doctor live", () => {
    expect(liveAllowed(false, true, "started")).toBe(false);
    expect(liveAllowed(false, true, null)).toBe(false);
    expect(liveAllowed(false, true, "submitted")).toBe(true);
    expect(liveAllowed(true, true, null)).toBe(true);
    expect(liveAllowed(false, false, null)).toBe(true);
  });

  it("expires the link after 30 days", () => {
    expect(onboardingLinkExpiry(new Date("2026-12-01T00:00:00Z")).toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });

  it("finds the surname for the welcome", () => {
    expect(doctorSurname("Dr Naledi Dlamini")).toBe("Dlamini");
    expect(doctorSurname("Anna van der Merwe")).toBe("Merwe");
  });

  it("dispatches any section", () => {
    expect(sanitiseSection("fees", { feeQuick: "350" }).ok).toBe(true);
  });
});

describe("photo", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]);

  it("takes JPEG and PNG by their bytes, up to 5 MB", () => {
    expect(photoCheck(1000, jpeg)).toEqual({ ok: true, type: "jpeg" });
    expect(photoCheck(1000, png)).toEqual({ ok: true, type: "png" });
    expect(photoCheck(1000, gif)).toEqual({ ok: false, issue: "type" });
    expect(photoCheck(5 * 1024 * 1024 + 1, jpeg)).toEqual({ ok: false, issue: "tooBig" });
    expect(photoCheck(0, jpeg)).toEqual({ ok: false, issue: "empty" });
  });
});

describe("showsClaimsLine", () => {
  it("shows the medical aid line only for a Yes", () => {
    expect(showsClaimsLine(true)).toBe(true);
    expect(showsClaimsLine(false)).toBe(false);
    expect(showsClaimsLine(null)).toBe(false);
    expect(showsClaimsLine(undefined)).toBe(false);
  });
});
