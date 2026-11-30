/**
 * Email templates. Pure: a template takes only its language, never data, so a
 * score, symptom, medicine or answer has no way into an email. Plain text only,
 * which also means SES has nothing to add an open-tracking pixel to.
 *
 * English and Afrikaans are written; isiZulu and isiXhosa fall back to English
 * until they have reviewed translations. Every footer carries SADAG's number.
 */

export const EMAIL_TEMPLATES = ["ses-test", "blanket-kept"] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export const EMAIL_LANGUAGES = ["en", "af", "zu", "xh"] as const;
export type EmailLanguage = (typeof EMAIL_LANGUAGES)[number];

export const SADAG_NUMBER = "0800 567 567";

type Written = "en" | "af";

export interface RenderedEmail {
  subject: string;
  text: string;
}

const FOOTER: Record<Written, string> = {
  en: [
    `If things feel hard right now, SADAG's free helpline is ${SADAG_NUMBER}.`,
    "Mandi, joinmandi.com",
  ].join("\n"),
  af: [
    `As dinge nou vir jou swaar voel, is SADAG se gratis hulplyn ${SADAG_NUMBER}.`,
    "Mandi, joinmandi.com",
  ].join("\n"),
};

const BODIES: Record<EmailTemplate, Record<Written, RenderedEmail>> = {
  "ses-test": {
    en: {
      subject: "Mandi test email",
      text: [
        "Hello,",
        "",
        "This is a test from the Mandi platform, sent through Amazon SES in Cape Town.",
        "If it reached your inbox, sending works.",
        "",
        "Mandi",
      ].join("\n"),
    },
    af: {
      subject: "Mandi-toetse-pos",
      text: [
        "Hallo,",
        "",
        "Hierdie is 'n toets van die Mandi-platform, gestuur deur Amazon SES in Kaapstad.",
        "As dit in jou inkassie beland het, werk die stuur.",
        "",
        "Mandi",
      ].join("\n"),
    },
  },
  "blanket-kept": {
    en: {
      subject: "Your Mandi blanket is waiting",
      text: [
        "Hello,",
        "",
        "Thank you for stitching your blanket with us.",
        "It's waiting for you on Mandi, along with the full questionnaire and a place on the journey whenever you're ready.",
        "",
        "Find it at https://joinmandi.com",
        "",
        "Mandi",
      ].join("\n"),
    },
    af: {
      subject: "Jou Mandi-kombers wag vir jou",
      text: [
        "Hallo,",
        "",
        "Dankie dat jy jou kombers saam met ons gestik het.",
        "Dit wag vir jou op Mandi, saam met die volle vraelys en 'n plek op die reis wanneer jy ook al gereed is.",
        "",
        "Kry dit by https://joinmandi.com",
        "",
        "Mandi",
      ].join("\n"),
    },
  },
};

export function isEmailTemplate(value: string): value is EmailTemplate {
  return (EMAIL_TEMPLATES as readonly string[]).includes(value);
}

/** The language a template is written in: af stays af, everything else is en. */
export function writtenLanguage(lang: string): Written {
  return lang === "af" ? "af" : "en";
}

export function renderEmail(template: EmailTemplate, lang: string): RenderedEmail {
  const written = writtenLanguage(lang);
  const body = BODIES[template][written];
  return { subject: body.subject, text: `${body.text}\n\n--\n${FOOTER[written]}\n` };
}
