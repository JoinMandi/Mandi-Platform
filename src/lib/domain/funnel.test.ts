import { describe, expect, it } from "vitest";
import {
  barShare,
  completedByLanguage,
  completedBySource,
  FEWER_THAN_5,
  h1Table,
  matchedWithin48h,
  parseWeek,
  percent,
  shiftWeek,
  shown,
  sourceKey,
  weekBounds,
  weekOf,
  weekShort,
  weekTitle,
} from "./funnel";

const at = (iso: string) => new Date(iso);

describe("the fewer-than-5 rule", () => {
  it.each([0, 1, 4])("hides %i", (n) => {
    expect(shown(n)).toBe(FEWER_THAN_5);
  });

  it("shows 5 and more, with a thousands comma", () => {
    expect(shown(5)).toBe("5");
    expect(shown(1234)).toBe("1,234");
  });

  it("hides a percentage whose base or part is fewer than 5 women", () => {
    expect(percent(1, 4)).toBe(FEWER_THAN_5);
    // 2 of 28 would show 7.1% and give away the 2.
    expect(percent(2, 28, 1)).toBe(FEWER_THAN_5);
    expect(percent(0, 28, 1)).toBe(FEWER_THAN_5);
    expect(percent(5, 25, 1)).toBe("20.0%");
    expect(percent(24, 25)).toBe("96%");
  });

  it("draws no bar for a hidden figure", () => {
    expect(barShare(4, 10)).toBe(0);
    expect(barShare(5, 10)).toBe(0.5);
    expect(barShare(5, 0)).toBe(0);
  });
});

describe("weeks, Monday to Sunday in South African time", () => {
  it("puts Sunday 23:30 SAST in the week before, and Monday 00:30 SAST in the new week", () => {
    expect(weekOf(at("2026-12-20T21:30:00Z"))).toBe("2026-12-14"); // Sun 23:30 SAST
    expect(weekOf(at("2026-12-20T22:30:00Z"))).toBe("2026-12-21"); // Mon 00:30 SAST
  });

  it("bounds a week at SAST midnight", () => {
    const { start, end } = weekBounds("2026-12-14");
    expect(start.toISOString()).toBe("2026-12-13T22:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-20T22:00:00.000Z");
  });

  it("accepts only a real Monday from the URL", () => {
    const now = at("2026-12-16T10:00:00Z");
    expect(parseWeek("2026-12-21", now)).toBe("2026-12-21");
    expect(parseWeek("2026-12-22", now)).toBe("2026-12-14");
    expect(parseWeek("2026-02-30", now)).toBe("2026-12-14");
    expect(parseWeek("'; drop", now)).toBe("2026-12-14");
    expect(parseWeek(undefined, now)).toBe("2026-12-14");
  });

  it("titles a week, across a month too", () => {
    expect(weekTitle("2026-12-14")).toBe("14 to 20 December");
    expect(weekTitle("2026-12-28")).toBe("28 December to 3 January");
    expect(weekShort("2026-12-28")).toBe("28 Dec to 3 Jan");
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
    expect(shiftWeek("2026-12-14", -1)).toBe("2026-12-07");
  });
});

describe("sources", () => {
  it("puts a kykNET arrival on the latest broadcast night on or before her day", () => {
    expect(sourceKey("kyknet", at("2026-12-14T19:00:00Z"))).toBe("kyknet:2026-12-14");
    expect(sourceKey("kyknet", at("2026-12-20T21:59:00Z"))).toBe("kyknet:2026-12-14"); // Sun 23:59 SAST
    expect(sourceKey("kyknet", at("2026-12-20T22:01:00Z"))).toBe("kyknet:2026-12-21");
    expect(sourceKey("kyknet", at("2027-02-01T10:00:00Z"))).toBe("kyknet:2027-01-04");
    expect(sourceKey("kyknet", at("2026-12-01T10:00:00Z"))).toBe("kyknet:early");
    expect(sourceKey("fb", at("2026-12-15T10:00:00Z"))).toBe("fb");
    expect(sourceKey(null, at("2026-12-15T10:00:00Z"))).toBe("direct");
  });

  it("lists every row in the board's order, and an early kykNET row only when there is one", () => {
    const rows = completedBySource([
      { source: "kyknet", arrivedAt: at("2026-12-15T08:00:00Z"), language: "af" },
      { source: "rooirose", arrivedAt: at("2026-12-15T08:00:00Z"), language: "en" },
    ]);
    expect(rows.map((r) => r.label)).toEqual([
      "kykNET 14 Dec",
      "kykNET 21 Dec",
      "kykNET 28 Dec",
      "kykNET 4 Jan",
      "Meta",
      "Rooi Rose",
      "Shared by a friend",
      "Direct",
    ]);
    expect(rows[0].n).toBe(1);
    const early = completedBySource([{ source: "kyknet", arrivedAt: at("2026-12-01T08:00:00Z"), language: "en" }]);
    expect(early[0]).toEqual({ label: "kykNET, before 14 Dec", n: 1 });
  });

  it("counts languages: English and Afrikaans always, others only when present", () => {
    const w = (language: string | null) => ({ source: "direct" as const, arrivedAt: at("2026-12-15T08:00:00Z"), language });
    expect(completedByLanguage([w("af"), w(null)])).toEqual([
      { label: "English", n: 1 },
      { label: "Afrikaans", n: 1 },
    ]);
    expect(completedByLanguage([w("zu")]).map((r) => r.label)).toEqual(["English", "Afrikaans", "isiZulu"]);
  });
});

describe("matched within 48 hours", () => {
  const now = at("2026-12-20T12:00:00Z");
  it("counts matched in time, late, and missed; leaves out a woman still inside her 48 hours", () => {
    const result = matchedWithin48h(
      [
        { paidAt: at("2026-12-15T10:00:00Z"), matchedAt: at("2026-12-16T10:00:00Z") }, // in time
        { paidAt: at("2026-12-15T10:00:00Z"), matchedAt: at("2026-12-17T10:00:01Z") }, // late
        { paidAt: at("2026-12-15T10:00:00Z"), matchedAt: null }, // missed
        { paidAt: at("2026-12-19T12:00:00Z"), matchedAt: null }, // still has time
      ],
      now,
    );
    expect(result).toEqual({ base: 3, within: 1 });
  });
});

describe("H1", () => {
  const seen = (iso: string, group: "A" | "B", paidIso: string | null = null) => ({
    group,
    firstSeen: at(iso),
    firstPaid: paidIso ? at(paidIso) : null,
  });

  it("groups by the week she first saw the paywall and counts a payment within 30 days", () => {
    const table = h1Table(
      [
        seen("2026-12-15T10:00:00Z", "A", "2027-01-10T10:00:00Z"), // paid in week 3, counts for week 1
        seen("2026-12-15T10:00:00Z", "A", "2027-01-15T10:00:01Z"), // 31 days: does not count
        seen("2026-12-16T10:00:00Z", "B"),
        seen("2026-12-22T10:00:00Z", "B", "2026-12-22T11:00:00Z"),
      ],
      at("2027-01-21T00:00:00Z"),
    );
    expect(table.weeks.map((w) => w.week)).toEqual(["2026-12-14", "2026-12-21"]);
    expect(table.weeks[0]).toMatchObject({ closesOn: "2027-01-19", closed: true, groups: { A: { saw: 2, paid: 1 }, B: { saw: 1, paid: 0 } } });
    expect(table.weeks[1]).toMatchObject({ closesOn: "2027-01-26", closed: false });
    // Only the closed week is in the total.
    expect(table.closedTotal).toEqual({ A: { saw: 2, paid: 1 }, B: { saw: 1, paid: 0 } });
  });

  it("keeps a week open until the end of its last day plus 30 days, SAST", () => {
    const women = [seen("2026-12-15T10:00:00Z", "A")];
    expect(h1Table(women, at("2027-01-19T21:59:00Z")).weeks[0].closed).toBe(false); // 19 Jan 23:59 SAST
    expect(h1Table(women, at("2027-01-19T22:00:00Z")).weeks[0].closed).toBe(true);
  });
});
