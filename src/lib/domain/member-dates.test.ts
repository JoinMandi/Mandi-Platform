import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  greetingFor,
  isDayKey,
  longDate,
  memberLanguage,
  sastDay,
  shortDate,
} from "./member-dates";

describe("member dates", () => {
  it("writes the day out in her language, never 12/4/2026", () => {
    expect(longDate("2027-01-20", "en")).toBe("Wednesday 20 January");
    expect(longDate("2027-01-20", "af")).toBe("Woensdag 20 Januarie");
    expect(shortDate("2026-12-14", "en")).toBe("14 Dec");
    expect(shortDate("2026-12-14", "af")).toBe("14 Des");
  });

  it("uses the SAST day for a timestamp", () => {
    // 23:30 UTC on 13 Dec is 01:30 on 14 Dec in South Africa.
    expect(sastDay(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-14");
    expect(shortDate("2026-12-13T23:30:00Z", "en")).toBe("14 Dec");
  });

  it("greets by the SAST hour", () => {
    expect(greetingFor(new Date("2026-12-14T09:59:00Z"))).toBe("morning"); // 11:59
    expect(greetingFor(new Date("2026-12-14T10:00:00Z"))).toBe("afternoon"); // 12:00
    expect(greetingFor(new Date("2026-12-14T14:59:00Z"))).toBe("afternoon"); // 16:59
    expect(greetingFor(new Date("2026-12-14T15:00:00Z"))).toBe("evening"); // 17:00
    expect(greetingFor(new Date("2026-12-14T22:30:00Z"))).toBe("morning"); // 00:30 next day
  });

  it("checks day keys and counts days", () => {
    expect(isDayKey("2026-12-14")).toBe(true);
    expect(isDayKey("2026-02-30")).toBe(false);
    expect(isDayKey("14/12/2026")).toBe(false);
    expect(daysBetween("2026-12-14", "2027-01-08")).toBe(25);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("is Afrikaans for af only", () => {
    expect(memberLanguage("af")).toBe("af");
    expect(memberLanguage("zu")).toBe("en");
    expect(memberLanguage(null)).toBe("en");
  });
});
