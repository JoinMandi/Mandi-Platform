import { describe, expect, it } from "vitest";
import {
  COMPANY_LINE,
  EMAIL_LANGUAGES,
  EMAIL_TEMPLATES,
  SADAG_NUMBER,
  renderEmail,
  sampleParams,
  translationStatus,
  writtenLanguage,
  type EmailTemplate,
} from "./email-templates";

const origin = "https://staging.joinmandi.co.za";
const ctx = { origin };
const render = (t: EmailTemplate, lang: string) => renderEmail(t, lang, sampleParams(t, origin), ctx);

const every = EMAIL_TEMPLATES.flatMap((t) => EMAIL_LANGUAGES.map((l) => [t, l] as const));

// Words that would mean a score, a symptom or a medicine had crept in, in
// English and Afrikaans.
const FORBIDDEN = [
  /score/i, /\btelling/i, /menoscore/i, /\bband\b/i, /\bmild\b|moderate|significant/i,
  /symptom|simptoom|simptome/i, /hot flush|warm gloed|night sweat|nagsweet/i,
  /\bsleep|\bslaap|\bmood|\bbui\b|anxiety|\bangs\b|depress/i, /\bjoint|gewrig|libido|vaginal|bladder|\bblaas/i,
  /\bhrt\b|\bmht\b|hormone|hormoon|oestrogen|estrogen|estrogeen|progesterone|testosterone/i,
  /medicine|medisyne|medication|medikasie|prescri|voorskrif|\bpill|\bpil\b|tablet|\bdose|dosis/i,
];

// The board's own words that name a topic, never hers: the results PDF's
// sections ("more about sleep, mood, and memory and focus") and the tip to
// bring her medicines to the doctor. Taken out before the check, nowhere else.
const BOARD_PHRASES = [
  "sleep, mood, and memory and focus",
  "Bring your medicines, or photos of the boxes.",
  "slaap, gemoed, en geheue en fokus",
  "Bring jou medisyne saam, of foto's van die bokse.",
];

function withoutBoardPhrases(text: string): string {
  return BOARD_PHRASES.reduce((s, p) => s.split(p).join(""), text);
}

describe("renderEmail", () => {
  it.each(every)("%s (%s) has SADAG and the company line in the footer", (template, lang) => {
    const { text, html } = render(template, lang);
    const footer = text.split("\n--\n")[1];
    expect(footer).toContain(`SADAG ${SADAG_NUMBER}`);
    expect(footer).toContain(COMPANY_LINE);
    expect(html).toContain(`SADAG ${SADAG_NUMBER}`);
    expect(html).toContain(COMPANY_LINE);
  });

  it.each(every)("%s (%s) has no score, symptom or medicine", (template, lang) => {
    const { subject, text, preheader } = render(template, lang);
    const all = withoutBoardPhrases(`${subject}\n${preheader}\n${text}`);
    for (const word of FORBIDDEN) expect(all).not.toMatch(word);
  });

  it.each(every)("%s (%s) leaves no placeholder unfilled and has no em dash", (template, lang) => {
    const { subject, text, html, preheader } = render(template, lang);
    for (const s of [subject, text, html, preheader]) {
      expect(s).not.toMatch(/\{[A-Za-z]+\}/);
      expect(s).not.toMatch(/\[(Name|town|number|___|May 2027|Ph)/);
      expect(s).not.toContain("—");
    }
  });

  it.each(every)("%s (%s): plain text has no markup and the same words as the HTML", (template, lang) => {
    const { text, html } = render(template, lang);
    expect(text).not.toMatch(/<[a-z][^>]*>/i);
    expect(text).not.toContain("**");
    // Every paragraph of the text part appears in the HTML.
    const visible = html
      .replace(/<br>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"');
    for (const line of text.split("\n")) {
      const words = line.replace(/^\d+\. /, "").replace(/: https?:\/\/\S+$/, "").trim();
      if (words && words !== "--") expect(visible).toContain(words);
    }
  });

  it.each(every)("%s (%s): no web fonts, no tracking, one remote image (the logo)", (template, lang) => {
    const { html } = render(template, lang);
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@import|<link/i);
    expect(html).not.toMatch(/<script/i);
    const images = html.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(1);
    expect(images[0]).toContain(`src="${origin}/brand/mandi-v4-logo.png"`);
    expect(images[0]).toContain('alt="Mandi"');
    expect(html).not.toMatch(/url\(/);
    // Every link goes to our own origin, or to Calendly, unwrapped.
    const hrefs = (html.match(/href="[^"]+"/g) ?? []).map((m) => m.slice(6, -1));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(href.startsWith(`${origin}/`) || href.startsWith("https://calendly.com/")).toBe(true);
    }
  });

  it.each(every)("%s (%s): 600 px tables, Montserrat stack, gradient over a solid fallback", (template, lang) => {
    const { html } = render(template, lang);
    expect(html).toContain('width="600"');
    expect(html).toContain("max-width:600px");
    expect(html).toContain("font-family:Montserrat, Arial, sans-serif");
    expect(html).toMatch(/bgcolor="#FFAA4F|bgcolor="#FFD66B/);
    expect(html).toContain('bgcolor="#FFF9F1"');
  });

  it("writes Afrikaans in Afrikaans and falls back to English for zu and xh", () => {
    expect(render("blanket-kept", "af").subject).toBe("Jou Mandi-kombers wag vir jou");
    const content = (t: EmailTemplate, l: string) => {
      const { status: _status, ...rest } = render(t, l);
      return rest;
    };
    expect(content("blanket-kept", "zu")).toEqual(content("blanket-kept", "en"));
    expect(content("welcome", "xh")).toEqual(content("welcome", "en"));
    expect(writtenLanguage("af")).toBe("af");
    expect(writtenLanguage("nope")).toBe("en");
  });

  it("marks the board's Afrikaans as machine-drafted and Meet your doctor as English only", () => {
    expect(translationStatus("welcome", "af")).toBe("machine-drafted");
    expect(translationStatus("thank-you", "af")).toBe("machine-drafted");
    expect(translationStatus("welcome", "en")).toBe("written");
    expect(translationStatus("welcome", "zu")).toBe("fallback");
    expect(translationStatus("meet-doctor", "af")).toBe("english-only");
    expect(render("meet-doctor", "af")).toMatchObject({ written: "en", subject: "Meet your Mandi doctor, Dr Sample" });
  });
});

describe("the board's copy", () => {
  it("sender names per template", () => {
    expect(render("results", "en").fromName).toBe("Mandi");
    expect(render("meet-doctor", "en").fromName).toBe("Hermi at Mandi");
    expect(render("thank-you", "en").fromName).toBe("Evelien, Hermi and Busi at Mandi");
  });

  it("results (TP22b)", () => {
    const e = render("results", "en");
    expect(e.subject).toBe("Your Mandi results are here");
    expect(e.preheader).toBe("Your blanket, doctor summary and tips for the conversation.");
    expect(e.text).toContain("My-Mandi-results.pdf attached");
    expect(e.text).toContain("Taking it to your doctor");
    expect(e.text).toContain("See what joining includes: https://staging.joinmandi.co.za/join");
    expect(e.text).toContain("You're getting this because you asked for your results and agreed to hear from Mandi.");
    expect(e.text).toContain("Stop these emails: https://staging.joinmandi.co.za/email-preferences");
  });

  it("welcome (TP22, TP36) fills Hermi's WhatsApp number from its field", () => {
    const e = renderEmail("welcome", "en", { hermiWhatsApp: "+27821234567", confirmUrl: `${origin}/my-journey` }, ctx);
    expect(e.subject).toBe("Welcome to Mandi. We're so glad you're here.");
    expect(e.text).toContain("Message her on WhatsApp on +27 82 123 4567 about booking");
    expect(e.text).toContain("1. Within 48 hours we match you with a doctor who speaks your language.");
    expect(e.text).toContain("Confirm my email and go to my Mandi: https://staging.joinmandi.co.za/my-journey");
  });

  it("meet your doctor (TP37) fills Dr [Name], [town], the fee range and the intro", () => {
    const e = renderEmail(
      "meet-doctor",
      "en",
      {
        doctorName: "Naidoo",
        doctorFullName: "Priya Naidoo",
        town: "Durbanville",
        doctorLanguages: "English,Afrikaans",
        doctorIntro: "I have worked with women in midlife for twelve years.",
        feeFrom: "650",
        feeTo: "850",
        bookingUrl: "https://calendly.com/mandi-naidoo/30min",
      },
      ctx,
    );
    expect(e.subject).toBe("Meet your Mandi doctor, Dr Naidoo");
    expect(e.text).toContain(
      "I'm Hermi from Mandi. I've matched you with Dr Priya Naidoo, a GP in Durbanville trained in menopause care, who speaks English and Afrikaans.",
    );
    expect(e.text).toContain("2. Pick a day and time in Dr Naidoo's calendar.");
    expect(e.text).toContain("Dr Naidoo's fee is about R650 to R850 for the first 30 minutes, paid to the practice.");
    expect(e.text).toContain("Warmly,\nHermi King, Mandi");
    expect(e.html).toContain('<strong style="font-weight:700;">Dr Priya Naidoo</strong>');
  });

  it("reminder offer (TP52) and six-week check-in (TP54) write the follow-up date", () => {
    expect(render("reminder-offer", "en").text).toContain(
      "Your follow-up with Dr Sample is on Thursday 18 February at 18:00. We'll remind you of that too.",
    );
    const six = render("checkin-6week", "en");
    expect(six.preheader).toBe("Ten minutes before your follow-up on Thursday.");
    expect(six.text).toContain("answer the same questions as in December and see your two blankets side by side.");
    expect(six.text).toContain("we'll send one gentle reminder on Wednesday.");
    expect(render("checkin-6week", "af").text).toContain("op Donderdag 18 Februarie");
  });

  it("thank you (TP61) fills [May 2027]", () => {
    expect(render("thank-you", "en").text).toContain("In May 2027 we'll share what we learned together, without any names.");
    expect(render("thank-you", "af").text).toContain("In Mei 2027 sal ons deel");
  });

  it("escapes field values in the HTML", () => {
    const e = renderEmail("meet-doctor", "en", { ...sampleParams("meet-doctor", origin), doctorName: "O'Neil" }, ctx);
    expect(e.html).toContain("Dr O&#39;Neil");
    expect(e.html).not.toContain("Dr O'Neil");
  });
});
