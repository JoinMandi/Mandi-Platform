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
import en from "../../../public/locales/en/common.json";
import af from "../../../public/locales/af/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";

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

// The board's own words that name a topic, never hers: the tip to bring her
// medicines to the doctor. Taken out before the check, nowhere else.
const BOARD_PHRASES = [
  "Bring your medicines, or photos of the boxes.",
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

  it.each(EMAIL_LANGUAGES)("the results email (%s) names no area, only the areas that weigh on her most", (lang) => {
    const { subject, text, preheader, html } = render("results", lang);
    const all = `${subject}\n${preheader}\n${text}\n${html}`;
    const areas = [en, af, zu, xh].flatMap((l) =>
      Object.values(l.questionnaire.domain as Record<string, { title: string }>).map((d) => d.title),
    );
    for (const area of areas) expect(all.toLowerCase()).not.toContain(area.toLowerCase());
    for (const old of ["memory and focus", "geheue en fokus", "gemoed"]) expect(all).not.toContain(old);
    expect(text).toContain(
      writtenLanguage(lang, "results") === "af"
        ? "en meer oor die areas wat die swaarste op jou weeg."
        : "and more about the areas that weigh on you most.",
    );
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

  it.each(every)("%s (%s): 600 px tables, the font stack, gradient over a solid fallback", (template, lang) => {
    const { html } = render(template, lang);
    expect(html).toContain('width="600"');
    expect(html).toContain("max-width:600px");
    expect(html).toContain("font-family:Montserrat, 'Segoe UI', Helvetica, Arial, sans-serif");
    expect(html).not.toMatch(/font-family:Montserrat, Arial/);
    expect(html).toMatch(/bgcolor="#FFAA4F"|bgcolor="#FFD66B"/);
    expect(html).toContain('bgcolor="#FFF9F1"');
  });

  it.each(every)("%s (%s): stays light in dark mode where the app allows", (template, lang) => {
    const { html } = render(template, lang);
    expect(html).toContain('<meta name="color-scheme" content="light only">');
    expect(html).toContain('<meta name="supported-color-schemes" content="light only">');
    expect(html).toContain(":root{color-scheme:light only;");
    // Outlook's dark mode: text, card and footer colours back to the board.
    for (const rule of [
      "[data-ogsc] .m-ink,.m-ink[data-ogsc]{color:#2C1810 !important;}",
      "[data-ogsc] .m-body,.m-body[data-ogsc]{color:#4A352B !important;}",
      "[data-ogsc] .m-soft,.m-soft[data-ogsc]{color:#5A4236 !important;}",
      "[data-ogsb] .m-bg-card,.m-bg-card[data-ogsb]{background-color:#FFF1CF !important;}",
      "[data-ogsb] .m-bg-foot,.m-bg-foot[data-ogsb]{background-color:#FFF9F1 !important;}",
    ]) {
      expect(html).toContain(rule);
    }
    // Page, banner, button and footer backgrounds drawn as gradients over a solid colour.
    expect(html).toContain("background-color:#FFFFFF;background-image:linear-gradient(#FFFFFF,#FFFFFF);");
    expect(html).toContain("background-color:#FFF9F1;background-image:linear-gradient(#FFF9F1,#FFF9F1);");
    expect(html).toMatch(/background-color:#FF(AA4F|D66B);background-image:radial-gradient\([^;]+\),linear-gradient\(135deg/);
    // Every element with a background image can drop it in Gmail.
    for (const tag of html.match(/<[a-z0-9]+ [^>]*background-image:[^>]*>/g) ?? []) {
      if (!tag.startsWith("<body")) expect(tag).toContain("m-gi");
    }
    expect(html).toContain("u + .m-body .m-gi{background-image:none !important;}");
    // Gmail: banner, buttons and step numbers in Mandi brown with cream text.
    expect(html).toContain(
      "u + .m-body .m-bg-banner,u + .m-body .m-bg-thanks,u + .m-body .m-bg-btn,u + .m-body .m-bg-step{background-color:#673C33 !important;}",
    );
    expect(html).toContain("u + .m-body .m-bg-btn a,u + .m-body .m-bg-step,u + .m-body .m-banner-label{color:#FFFBF3 !important;}");
    // Every bit of coloured text carries a class Outlook's rules can restore.
    for (const tag of html.match(/<(strong|p|h1|a)\b[^>]*>/g) ?? []) expect(tag).toMatch(/class="m-/);
    expect(html).toContain('<body class="m-body"');
    // The logo on a cream rounded badge.
    expect(html).toMatch(/bgcolor="#FFFBF3" class="m-bg-badge m-gi" style="padding:6px 9px;border-radius:12px;[^"]*">\s*<img /);
  });

  it("buttons and cards use a gradient over a solid colour", () => {
    const { html } = render("reminder-offer", "en");
    expect(html).toContain("background-color:#FFAA4F;background-image:linear-gradient(90deg,#FFC94F");
    expect(render("results", "en").html).toContain('class="m-ink m-banner-label"');
    expect(html).toContain("background-color:#FFF1CF;background-image:linear-gradient(135deg,#FFF1CF");
    expect(html).toMatch(/class="m-bg-white m-gi" style="border:2px solid #F7A267;[^"]*background-image:linear-gradient\(#FFFFFF,#FFFFFF\)/);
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

// The welcome email keeps Hermi in its WhatsApp card, as on the board.
function withoutWelcomeCard(text: string): string {
  return text
    .split("\n")
    .filter((l) => !/Meet Hermi|Ontmoet Hermi/.test(l))
    .join("\n");
}

describe("the board's copy", () => {
  it.each(every)("%s (%s) comes from Mandi, and only the welcome card names a person", (template, lang) => {
    const e = render(template, lang);
    expect(e.fromName).toBe("Mandi");
    const people = withoutWelcomeCard(`${e.subject}\n${e.preheader}\n${e.text}`);
    expect(people).not.toMatch(/\b(Evelien|Busi|I'm|I've|I'll)\b/);
    if (template !== "welcome") expect(people).not.toMatch(/Hermi/);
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
    expect(e.text).toContain("2. We email you your doctor's name, photo and a calendar to pick a time.");
    expect(render("welcome", "af").text).toContain("2. Ons e-pos jou jou dokter se naam, foto en 'n kalender om 'n tyd te kies.");
    expect(e.text).toContain("Confirm my email and go to my Mandi: https://staging.joinmandi.co.za/my-journey");
  });

  it("password-reset carries Mandi's own link, in English or Afrikaans", () => {
    const resetUrl = `${origin}/signin/reset?token=AbcDef123456`;
    const en = renderEmail("password-reset", "en", { resetUrl }, ctx);
    expect(en.fromName).toBe("Mandi");
    expect(en.subject).toBe("Choose a new Mandi password");
    expect(en.text).toContain(`Choose my new password: ${resetUrl}`);
    expect(en.text).toContain("The link works once, for one hour.");
    const af = renderEmail("password-reset", "af", { resetUrl }, ctx);
    expect(af.subject).toBe("Kies 'n nuwe Mandi-wagwoord");
    expect(af.status).toBe("machine-drafted");
    expect(renderEmail("password-reset", "zu", { resetUrl }, ctx).subject).toBe(en.subject);
    expect(() => renderEmail("password-reset", "en", { resetUrl: "https://evil.example/reset" }, ctx)).toThrow(/resetUrl/);
  });

  it("the failed-payment alert is word for word the Stage 3b email, with no reference or inbox id", () => {
    const e = renderEmail("payment-failed-alert", "en", {}, ctx);
    expect(e.subject).toBe("A Mandi payment didn't go through");
    expect(e.preheader).toBe("A card payment failed on Paystack.");
    expect(e.text).toContain(
      "Hello,\n\nA card payment for a Mandi membership didn't go through just now. Her journey shows the payment as failed, and nothing was taken.\n\nThe details are in the Paystack dashboard, under Transactions. This email holds nothing about her on purpose.\n\nMandi",
    );
    expect(e.text).not.toMatch(/reference|inbox id/i);
  });

  it.each([
    ["no_visitor", "A Mandi payment came in for someone we no longer hold"],
    ["gave_up", "A Mandi payment event couldn't be processed"],
  ] as const)("the %s payment alert carries the Paystack reference and the inbox id, nothing else", (alertCase, subject) => {
    const e = renderEmail("payment-failed-alert", "en", { alertCase, reference: "T123abc_x-1", inboxId: "4182" }, ctx);
    expect(e.subject).toBe(subject);
    expect(e.text).toContain("Paystack reference: T123abc_x-1");
    expect(e.text).toContain("Payment inbox id: 4182");
    expect(e.html).toContain("Paystack reference: T123abc_x-1");
    expect(e.text).not.toMatch(/\{[A-Za-z]+\}|@/);
    // Without a reference, its line is left out; the inbox id stays.
    const noRef = renderEmail("payment-failed-alert", "en", { alertCase, inboxId: "4182" }, ctx);
    expect(noRef.text).not.toContain("Paystack reference:");
    expect(noRef.text).toContain("Payment inbox id: 4182");
  });

  it("the payment alert refuses an email address, a bad reference, inbox id or case, and any other field", () => {
    const bad = [
      { alertCase: "no_visitor", reference: "her@example.com", inboxId: "1" },
      { alertCase: "no_visitor", reference: "has space", inboxId: "1" },
      { alertCase: "no_visitor", reference: "T1", inboxId: "0" },
      { alertCase: "no_visitor", reference: "T1", inboxId: "12a" },
      { alertCase: "refund", reference: "T1", inboxId: "1" },
      { alertCase: "gave_up", inboxId: "1", email: "x" },
    ];
    for (const params of bad) expect(() => renderEmail("payment-failed-alert", "en", params, ctx)).toThrow(/Email fields refused/);
  });

  it("welcome leaves Hermi's card out, with no placeholder, when there is no WhatsApp number", () => {
    for (const lang of ["en", "af"]) {
      const e = renderEmail("welcome", lang, { confirmUrl: `${origin}/join/confirm-email?token=abcdefgh1234` }, ctx);
      expect(e.text).not.toMatch(/Hermi|WhatsApp|\{hermiWhatsApp\}|\+27 00/);
      expect(e.html).not.toMatch(/Hermi|WhatsApp/);
      expect(e.text).toContain("https://staging.joinmandi.co.za/join/confirm-email?token=abcdefgh1234");
    }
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
      "We've matched you with Dr Priya Naidoo, a GP in Durbanville trained in menopause care, who speaks English and Afrikaans.",
    );
    expect(e.text).toContain("2. Pick a day and time in Dr Naidoo's calendar.");
    expect(e.text).toContain("Dr Naidoo's fee is about R650 to R850 for the first 30 minutes, paid to the practice.");
    // Signed by Mandi, like every email (Busi, 30 Nov).
    expect(e.text).toContain("Warmly,\nMandi");
    // Recording is part of every pilot appointment: no opt-out offered.
    expect(e.text).toContain(
      "1. Read how your consultation is voice-recorded. Because we are in a pilot, every appointment is recorded.",
    );
    expect(`${e.text}\n${e.html}`.toLowerCase()).not.toContain("say no");
    expect(e.text).toContain("Can't find a time within two weeks? Reply and we'll help.");
    expect(e.html).toContain('<strong class="m-body" style="font-weight:700;color:#4A352B;">Dr Priya Naidoo</strong>');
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
    const thanks = render("thank-you", "en");
    expect(thanks.preheader).toBe("A note from all of us at Mandi.");
    expect(thanks.text).toContain("In May 2027 we'll share what we learned together, without any names.");
    expect(thanks.text).toContain("With love and gratitude,\nMandi");
    expect(render("thank-you", "af").text).toContain("Met liefde en dankbaarheid,\nMandi");
    expect(render("thank-you", "af").text).toContain("In Mei 2027 sal ons deel");
  });

  it("escapes field values in the HTML", () => {
    const e = renderEmail("meet-doctor", "en", { ...sampleParams("meet-doctor", origin), doctorName: "O'Neil" }, ctx);
    expect(e.html).toContain("Dr O&#39;Neil");
    expect(e.html).not.toContain("Dr O'Neil");
  });
});
