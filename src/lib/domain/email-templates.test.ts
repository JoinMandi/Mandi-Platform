import { describe, expect, it } from "vitest";
import {
  EMAIL_LANGUAGES,
  EMAIL_TEMPLATES,
  SADAG_NUMBER,
  renderEmail,
  writtenLanguage,
} from "./email-templates";

const every = EMAIL_TEMPLATES.flatMap((t) => EMAIL_LANGUAGES.map((l) => [t, l] as const));

// Words that would mean a score, a symptom or a medicine had crept in, in
// English and Afrikaans.
const FORBIDDEN = [
  /score/i, /telling/i, /menoscore/i, /\bband\b/i, /mild|moderate|significant/i,
  /symptom|simptoom|simptome/i, /hot flush|warm gloed|night sweat|nagsweet/i,
  /sleep|slaap|mood|bui|anxiety|angs|depress/i, /joint|gewrig|libido|vaginal|bladder|blaas/i,
  /hrt|mht|hormone|hormoon|oestrogen|estrogen|estrogeen|progesterone|testosterone/i,
  /medicine|medisyne|medication|medikasie|prescri|voorskrif|pill|pil\b|tablet|dose|dosis/i,
];

describe("renderEmail", () => {
  it.each(every)("%s (%s) has SADAG's number in the footer", (template, lang) => {
    const { text } = renderEmail(template, lang);
    const footer = text.split("\n--\n")[1];
    expect(footer).toContain(SADAG_NUMBER);
  });

  it.each(every)("%s (%s) has no score, symptom or medicine", (template, lang) => {
    const { subject, text } = renderEmail(template, lang);
    for (const word of FORBIDDEN) {
      expect(subject).not.toMatch(word);
      expect(text).not.toMatch(word);
    }
  });

  it.each(every)("%s (%s) is plain text with no em dash", (template, lang) => {
    const { subject, text } = renderEmail(template, lang);
    expect(text).not.toMatch(/<[a-z][^>]*>/i);
    expect(subject + text).not.toContain("—");
  });

  it("writes Afrikaans in Afrikaans and falls back to English for zu and xh", () => {
    expect(renderEmail("blanket-kept", "af").subject).toBe("Jou Mandi-kombers wag vir jou");
    expect(renderEmail("blanket-kept", "zu")).toEqual(renderEmail("blanket-kept", "en"));
    expect(renderEmail("blanket-kept", "xh")).toEqual(renderEmail("blanket-kept", "en"));
    expect(writtenLanguage("af")).toBe("af");
    expect(writtenLanguage("nope")).toBe("en");
  });
});
