import { describe, expect, it } from "vitest";
import {
  chooseWeek,
  countText,
  FEWER_THAN_5,
  h1Table,
  kyknetNight,
  paidWithinWindow,
  shareText,
  shownCount,
  shownShare,
  weekBounds,
  weekOf,
  weekShort,
  weekTitle,
  weeklyFunnel,
  windowClosed,
  windowEnds,
  type FunnelFacts,
  type WomanFact,
} from "./funnel";

/** An instant from a SAST wall-clock time. */
const sast = (s: string) => new Date(`${s}+02:00`);

describe("weeks (SAST, Monday to Sunday)", () => {
  it("finds the Monday of a week", () => {
    expect(weekOf(sast("2026-12-14T00:00:00"))).toBe("2026-12-14");
    expect(weekOf(sast("2026-12-20T23:59:59"))).toBe("2026-12-14");
    // 23:30 UTC on Sunday is already Monday in South Africa.
    expect(weekOf(new Date("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
  });

  it("covers Monday 00:00 to the next Monday 00:00, SAST", () => {
    const b = weekBounds("2026-12-14");
    expect(b.start.toISOString()).toBe("2026-12-13T22:00:00.000Z");
    expect(b.end.toISOString()).toBe("2026-12-20T22:00:00.000Z");
  });

  it("names the week", () => {
    expect(weekTitle("2026-12-14")).toBe("Mon 14 to Sun 20 December");
    expect(weekTitle("2026-12-28")).toBe("Mon 28 December to Sun 3 January");
    expect(weekShort("2026-12-14")).toBe("14 to 20 Dec");
    expect(weekShort("2026-12-28")).toBe("28 Dec to 3 Jan");
  });

  it("picks the asked week, never a future one, never a non-Monday", () => {
    const now = sast("2026-12-23T10:00:00");
    expect(chooseWeek("2026-12-14", now)).toBe("2026-12-14");
    expect(chooseWeek("2027-01-04", now)).toBe("2026-12-21");
    expect(chooseWeek("2026-12-15", now)).toBe("2026-12-21");
    expect(chooseWeek("2026-02-30", now)).toBe("2026-12-21");
    expect(chooseWeek(undefined, now)).toBe("2026-12-21");
  });
});

describe("the fewer-than-5 rule", () => {
  it("hides any count under 5, zero included", () => {
    expect(shownCount(0)).toBeNull();
    expect(shownCount(4)).toBeNull();
    expect(shownCount(5)).toBe(5);
    expect(countText(null)).toBe(FEWER_THAN_5);
    expect(countText(1234)).toBe("1,234");
  });

  it("hides a share when either count is under 5", () => {
    expect(shownShare(4, 100)).toBeNull();
    expect(shownShare(4, 4)).toBeNull();
    expect(shownShare(16, 118)).toBeCloseTo(0.1356, 3);
    expect(shareText(shownShare(16, 118))).toBe("13.6%");
    expect(shareText(null)).toBe(FEWER_THAN_5);
  });
});

describe("kykNET nights", () => {
  it("counts a visitor towards the last broadcast on or before her first visit", () => {
    expect(kyknetNight(sast("2026-12-14T20:30:00"))).toBe("2026-12-14");
    expect(kyknetNight(sast("2026-12-20T09:00:00"))).toBe("2026-12-14");
    expect(kyknetNight(sast("2026-12-28T21:00:00"))).toBe("2026-12-28");
    expect(kyknetNight(sast("2027-01-20T21:00:00"))).toBe("2027-01-04");
    // Before the first broadcast (testing), and unknown: the first night.
    expect(kyknetNight(sast("2026-12-01T10:00:00"))).toBe("2026-12-14");
    expect(kyknetNight(null)).toBe("2026-12-14");
  });
});

const woman = (over: Partial<WomanFact> = {}): WomanFact => ({
  group: "A",
  firstPaywallAt: null,
  firstPaidAt: null,
  firstMatchedAt: null,
  paidReason: null,
  hasC3: false,
  ...over,
});

const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

describe("weeklyFunnel", () => {
  const now = sast("2026-12-23T12:00:00");
  const week = "2026-12-14";
  const inWeek = sast("2026-12-15T20:00:00");
  const before = sast("2026-12-10T20:00:00");

  const facts: FunnelFacts = {
    runs: [
      ...times(7, () => ({ startedAt: inWeek, submittedAt: inWeek, source: "kyknet" as const, firstSeenAt: inWeek, lang: "af" })),
      ...times(6, () => ({ startedAt: inWeek, submittedAt: inWeek, source: "fb" as const, firstSeenAt: inWeek, lang: "en" })),
      ...times(3, () => ({ startedAt: inWeek, submittedAt: null, source: "direct" as const, firstSeenAt: inWeek, lang: "en" })),
      ...times(2, () => ({ startedAt: inWeek, submittedAt: inWeek, source: "share" as const, firstSeenAt: inWeek, lang: "en" })),
      ...times(20, () => ({ startedAt: before, submittedAt: before, source: null, firstSeenAt: before, lang: "en" })),
    ],
    resultsEmails: [...times(6, () => inWeek), before],
    women: [
      ...times(6, (i) =>
        woman({
          group: "B",
          firstPaywallAt: inWeek,
          firstPaidAt: inWeek,
          paidReason: "doctor",
          hasC3: true,
          // Five matched within 48 hours, one after three days.
          firstMatchedAt: new Date(inWeek.getTime() + (i < 5 ? 20 : 72) * 3_600_000),
        }),
      ),
      ...times(5, () => woman({ group: "A", firstPaywallAt: inWeek })),
      ...times(2, () => woman({ group: "A", firstPaywallAt: inWeek, firstPaidAt: inWeek, paidReason: "diary" })),
    ],
  };

  const f = weeklyFunnel(facts, week, now);

  it("titles the week and offers the next one only when it has started", () => {
    expect(f.title).toBe("Mon 14 to Sun 20 December");
    expect(f.previous).toBe("2026-12-07");
    expect(f.next).toBe("2026-12-21");
    expect(weeklyFunnel(facts, "2026-12-21", now).next).toBeNull();
  });

  it("counts the week's KPIs", () => {
    expect(f.kpis.started).toBe(18);
    expect(f.kpis.completed).toBe(15);
    expect(f.kpis.downloaded).toBe(6);
    expect(f.kpis.sawPaywall).toBe(13);
    expect(f.kpis.paid).toBe(8);
    expect(f.kpis.matchedIn48h).toBeCloseTo(5 / 6, 5);
  });

  it("counts completed so far up to the end of the week", () => {
    expect(f.progress.completed).toBe(35);
    expect(f.progress.fill).toBeCloseTo(0.035, 5);
  });

  it("breaks completed down by source, hiding small counts", () => {
    const by = Object.fromEntries(f.bySource.map((b) => [b.label, b.value]));
    expect(by).toEqual({
      "kykNET 14 Dec": 7,
      "kykNET 21 Dec": null,
      "kykNET 28 Dec": null,
      "kykNET 4 Jan": null,
      Meta: 6,
      "Rooi Rose": null,
      "Shared by a friend": null,
      Direct: null,
    });
    expect(f.bySource[0].fill).toBe(1);
    expect(f.bySource.find((b) => b.label === "Shared by a friend")!.fill).toBe(0);
  });

  it("breaks completed down by language and the paywall by price group", () => {
    expect(f.byLanguage.map((b) => [b.label, b.value])).toEqual([
      ["English", 8],
      ["Afrikaans", 7],
    ]);
    expect(f.paywallByGroup.map((b) => [b.label, b.value])).toEqual([
      ["R99", 7],
      ["R149", 6],
    ]);
  });

  it("shows what mattered most by price group", () => {
    expect(f.matteredMost).toEqual([
      { label: "See a doctor", A: null, B: 6 },
      { label: "Daily diary", A: null, B: null },
      { label: "Menopause 101", A: null, B: null },
    ]);
  });

  it("leaves out of 'matched in 48h' a woman still inside her 48 hours", () => {
    const early = sast("2026-12-22T20:00:00");
    const g = weeklyFunnel(
      {
        runs: [],
        resultsEmails: [],
        women: [
          ...times(5, () => woman({ firstPaidAt: early, paidReason: "doctor", hasC3: true, firstMatchedAt: early })),
          woman({ firstPaidAt: early, paidReason: "doctor", hasC3: true }),
        ],
      },
      "2026-12-21",
      now,
    );
    expect(g.kpis.matchedIn48h).toBe(1);
  });
});

describe("H1", () => {
  it("counts a payment within 30 days of first seeing the paywall", () => {
    const seen = sast("2026-12-15T10:00:00");
    expect(paidWithinWindow(woman({ firstPaywallAt: seen, firstPaidAt: sast("2027-01-14T10:00:00") }))).toBe(true);
    expect(paidWithinWindow(woman({ firstPaywallAt: seen, firstPaidAt: sast("2027-01-14T10:00:01") }))).toBe(false);
    expect(paidWithinWindow(woman({ firstPaywallAt: seen }))).toBe(false);
  });

  it("keeps a week open until 30 days after its Sunday", () => {
    expect(windowEnds("2026-12-14")).toBe("2027-01-19");
    expect(windowClosed("2026-12-14", sast("2027-01-19T23:59:00"))).toBe(false);
    expect(windowClosed("2026-12-14", sast("2027-01-20T00:00:00"))).toBe(true);
  });

  it("rows by the week she first saw the paywall, totals closed weeks only", () => {
    const wk1 = sast("2026-12-15T10:00:00");
    const wk2 = sast("2026-12-22T10:00:00");
    const later = sast("2027-01-05T10:00:00");
    const women = [
      // Week 1, R99: 20 saw, 5 paid (one of them three weeks later: still the week she first saw it).
      ...times(20, (i) => woman({ group: "A", firstPaywallAt: wk1, firstPaidAt: i < 4 ? wk1 : i === 4 ? later : null })),
      // Week 1, R149: 10 saw, 2 paid.
      ...times(10, (i) => woman({ group: "B", firstPaywallAt: wk1, firstPaidAt: i < 2 ? wk1 : null })),
      // Week 2, R99: 30 saw, 6 paid. Its window is still open.
      ...times(30, (i) => woman({ group: "A", firstPaywallAt: wk2, firstPaidAt: i < 6 ? wk2 : null })),
    ];
    const t = h1Table(women, sast("2027-01-25T09:00:00"));
    expect(t.rows.map((r) => [r.weekLabel, r.group, r.saw, r.paid, r.closed])).toEqual([
      ["14 to 20 Dec", "R99", 20, 5, true],
      ["14 to 20 Dec", "R149", 10, null, true],
      ["21 to 27 Dec", "R99", 30, 6, false],
      ["21 to 27 Dec", "R149", null, null, false],
      ["28 Dec to 3 Jan", "R99", null, null, false],
      ["28 Dec to 3 Jan", "R149", null, null, false],
      ["4 to 10 Jan", "R99", null, null, false],
      ["4 to 10 Jan", "R149", null, null, false],
      ["11 to 17 Jan", "R99", null, null, false],
      ["11 to 17 Jan", "R149", null, null, false],
      ["18 to 24 Jan", "R99", null, null, false],
      ["18 to 24 Jan", "R149", null, null, false],
      ["25 to 31 Jan", "R99", null, null, false],
      ["25 to 31 Jan", "R149", null, null, false],
    ]);
    expect(t.rows[0].h1).toBeCloseTo(0.25, 5);
    expect(t.rows[1].h1).toBeNull();
    expect(t.total.R99).toEqual({ saw: 20, paid: 5, h1: 0.25 });
    expect(t.total.R149).toEqual({ saw: 10, paid: null, h1: null });
  });

  it("has no rows before anyone saw the paywall", () => {
    expect(h1Table([], new Date()).rows).toEqual([]);
  });
});
