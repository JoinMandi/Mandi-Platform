import { describe, expect, it } from "vitest";
import {
  EmailParamsError,
  assertFields,
  dayAndDate,
  fieldIssues,
  looksLikeHealth,
  monthAndYear,
  phoneForDisplay,
  weekday,
} from "./email-fields";
import { EMAIL_TEMPLATES, TEMPLATE_FIELDS, renderEmail, sampleParams } from "./email-templates";

const origin = "https://staging.joinmandi.co.za";
const ctx = { origin };

function issuesFor(template: (typeof EMAIL_TEMPLATES)[number], params: Record<string, unknown>) {
  return fieldIssues(TEMPLATE_FIELDS[template], params, ctx);
}

describe("check 2c.3: template fields", () => {
  it.each(EMAIL_TEMPLATES)("%s accepts its own sample fields", (template) => {
    expect(issuesFor(template, sampleParams(template, origin))).toEqual([]);
  });

  it.each(EMAIL_TEMPLATES)("%s refuses an unknown key, and doesn't echo its name", (template) => {
    const issues = issuesFor(template, { ...sampleParams(template, origin), menoScore: "64" });
    expect(issues).toContainEqual({ field: "(unknown)", reason: "unknown" });
    expect(JSON.stringify(issues)).not.toContain("menoScore");
  });

  it.each([
    ["score", { score: "64" }],
    ["symptoms", { symptoms: "hot flushes" }],
    ["answers", { answers: "Q17: 3" }],
    ["medicine", { medicine: "Estradiol gel" }],
  ])("refuses a %s key on every template", (_label, extra) => {
    for (const template of EMAIL_TEMPLATES) {
      expect(issuesFor(template, { ...sampleParams(template, origin), ...extra })).toContainEqual({
        field: "(unknown)",
        reason: "unknown",
      });
    }
  });

  it("refuses a missing required field, so nothing is ever invented", () => {
    const { doctorName: _drop, ...rest } = sampleParams("meet-doctor", origin);
    expect(issuesFor("meet-doctor", rest)).toEqual([{ field: "doctorName", reason: "missing" }]);
  });

  it("refuses params that are not a flat object of strings", () => {
    expect(issuesFor("results", ["x"] as never)).toEqual([{ field: "(params)", reason: "type" }]);
    expect(issuesFor("results", { joinUrl: 64 })).toEqual([{ field: "joinUrl", reason: "type" }]);
  });

  const meet = sampleParams("meet-doctor", origin);

  it.each([
    ["a score in the doctor's name", { doctorName: "Score 64" }, "format"],
    ["digits in the doctor's name", { doctorName: "Naidoo 64" }, "format"],
    ["a symptom as the town", { town: "Hot flushes" }, "health"],
    ["a medicine as the town", { town: "Estradiol" }, "health"],
    ["a symptom in the intro", { doctorIntro: "I help women with night sweats and insomnia." }, "health"],
    ["a medicine in the intro", { doctorIntro: "We will talk about HRT." }, "health"],
    ["an Afrikaans symptom in the intro", { doctorIntro: "Ek help vroue met warm gloede." }, "health"],
    ["a score shape in the intro", { doctorIntro: "Her blanket was 64/100." }, "health"],
    ["a percentage in the intro", { doctorIntro: "Better by 20 %." }, "health"],
    ["a question number in the intro", { doctorIntro: "She ticked Q17." }, "health"],
    ["a link in the intro", { doctorIntro: "See https://example.com" }, "format"],
    ["markup in the intro", { doctorIntro: "<b>Hello</b>" }, "format"],
    ["an unknown language", { doctorLanguages: "English,Klingon" }, "format"],
    ["a fee that isn't a number", { feeFrom: "about 600" }, "format"],
    ["an email address in a name", { doctorFullName: "her@example.com" }, "address"],
  ])("refuses %s", (_label, change, reason) => {
    const field = Object.keys(change)[0];
    expect(issuesFor("meet-doctor", { ...meet, ...change })).toEqual([{ field, reason }]);
  });

  it.each([
    ["a date that isn't ISO", { followUpDate: "18 Feb" }],
    ["an impossible date", { followUpDate: "2027-02-30" }],
    ["a time that isn't HH:MM", { followUpTime: "6pm" }],
  ])("refuses %s", (_label, change) => {
    const field = Object.keys(change)[0];
    expect(issuesFor("reminder-offer", { ...sampleParams("reminder-offer", origin), ...change })).toEqual([
      { field, reason: "format" },
    ]);
  });

  it("refuses a phone number that isn't +27 and nine digits", () => {
    expect(issuesFor("welcome", { ...sampleParams("welcome", origin), hermiWhatsApp: "082 123 4567" })).toEqual([
      { field: "hermiWhatsApp", reason: "format" },
    ]);
  });

  describe("links carry no health data and no email address", () => {
    const base = sampleParams("results", origin);
    it.each([
      ["another host", "https://evil.example/join", "link"],
      ["http on staging", "http://staging.joinmandi.co.za/join", "link"],
      ["her email in the query", `${origin}/join?email=her@example.com`, "address"],
      ["her email encoded", `${origin}/join?e=her%40example.com`, "address"],
      ["a score in the query", `${origin}/join?score=64`, "link"],
      ["tracking in the query", `${origin}/join?utm_source=email`, "link"],
      ["a symptom in the path", `${origin}/hot-flushes`, "health"],
      ["a medicine in the path", `${origin}/r/estradiol`, "health"],
      ["a fragment", `${origin}/join#score=64`, "link"],
      ["credentials", "https://user:pw@staging.joinmandi.co.za/join", "address"],
      ["a short token", `${origin}/join?token=abc`, "link"],
    ])("refuses %s", (_label, url, reason) => {
      expect(issuesFor("results", { ...base, joinUrl: url })).toEqual([{ field: "joinUrl", reason }]);
    });

    it.each([
      `${origin}/join`,
      `${origin}/join?token=Abc_123-xyz789`,
      `${origin}/join?token=Abc_123-xyz789&lang=af`,
      "https://calendly.com/mandi-sample/30min",
    ])("accepts %s", (url) => {
      expect(issuesFor("results", { ...base, joinUrl: url })).toEqual([]);
    });
  });

  it("throws an error that names fields and reasons, never values", () => {
    const secret = "night sweats";
    let caught: unknown;
    try {
      assertFields(TEMPLATE_FIELDS["meet-doctor"], { ...meet, town: secret }, ctx);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(EmailParamsError);
    expect((caught as Error).message).toContain("town (health)");
    expect((caught as Error).message).not.toContain(secret);
  });

  it("renderEmail refuses the same fields queueEmail would", () => {
    expect(() => renderEmail("results", "en", { joinUrl: `${origin}/join`, score: "64" }, ctx)).toThrow(EmailParamsError);
    expect(() => renderEmail("meet-doctor", "en", { ...meet, doctorIntro: "Ask about your HRT." }, ctx)).toThrow(EmailParamsError);
    expect(() => renderEmail("welcome", "en", {}, ctx)).toThrow(EmailParamsError);
  });
});

describe("looksLikeHealth", () => {
  it("matches whole words only", () => {
    expect(looksLikeHealth("Hot flushes")).toBe(true);
    expect(looksLikeHealth("Pinelands")).toBe(false);
    expect(looksLikeHealth("Stellenbosch")).toBe(false);
    expect(looksLikeHealth("trained in menopause care")).toBe(false);
  });
});

describe("formatting", () => {
  it("writes the board's dates in English and Afrikaans", () => {
    expect(dayAndDate("en", "2027-02-18")).toBe("Thursday 18 February");
    expect(dayAndDate("af", "2027-02-18")).toBe("Donderdag 18 Februarie");
    expect(weekday("en", "2027-02-18", -1)).toBe("Wednesday");
    expect(monthAndYear("en", "2027-05")).toBe("May 2027");
    expect(monthAndYear("af", "2027-05")).toBe("Mei 2027");
    expect(phoneForDisplay("+27821234567")).toBe("+27 82 123 4567");
  });
});
