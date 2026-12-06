/**
 * Email templates. Pure.
 *
 * The copy is Evelien's v4 board "9 · Emails to her", word for word, except
 * that every email comes from Mandi and speaks as Mandi: the team is not
 * front-facing (Busi, 30 Nov). Where the
 * board has a placeholder (Dr [Name], [town], R[___], [number], [May 2027])
 * the template takes a named field instead (src/lib/domain/email-fields.ts).
 * Fields are allowlisted per template and checked, so no score, symptom,
 * answer or medicine can reach an email. Nothing is invented: a missing
 * required field refuses to render.
 *
 * English is the board. Afrikaans is MACHINE-DRAFTED and waits for the
 * translator (TRANSLATION_STATUS). "Meet your doctor" is English only.
 * isiZulu and isiXhosa fall back to English until they have
 * reviewed translations.
 *
 * Every email: SADAG in the footer, the company line, no tracking pixel and no
 * tracked links (src/lib/domain/email-layout.ts).
 */
import {
  assertFields,
  dayAndDate,
  listInEnglish,
  monthAndYear,
  monthName,
  phoneForDisplay,
  shortDayAndDate,
  weekday,
  type EmailParams,
  type FieldSpec,
  type PaymentAlertCase,
} from "@/lib/domain/email-fields";
import {
  renderLayoutHtml,
  renderLayoutText,
  type Block,
  type FooterLink,
  type LayoutEmail,
} from "@/lib/domain/email-layout";

export const EMAIL_TEMPLATES = [
  "ses-test",
  "blanket-kept",
  "results",
  "welcome",
  "meet-doctor",
  "reminder-offer",
  "checkin-6week",
  "checkin-4month",
  "thank-you",
  "payment-failed-alert",
  "password-reset",
  "doctor-application-failed-alert",
  "data-request-alert",
  "new-appointment",
  "intake-reminder",
  "doctor-onboarding",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export const EMAIL_LANGUAGES = ["en", "af", "zu", "xh"] as const;
export type EmailLanguage = (typeof EMAIL_LANGUAGES)[number];

/** Every email comes from Mandi (decided by Busi, 30 Nov). */
export const FROM_NAME = "Mandi";

export const SADAG_NUMBER = "0800 567 567";
export const COMPANY_LINE = "JOINMANDI (PTY) LTD 2026/805791/07";

/** Tracker rows each template is built for. */
export const TEMPLATE_ROWS: Readonly<Record<EmailTemplate, string>> = {
  "ses-test": "Stage 2a",
  "blanket-kept": "Exhibition",
  results: "TP22b",
  welcome: "TP22, TP36",
  "meet-doctor": "TP37",
  "reminder-offer": "TP52",
  "checkin-6week": "TP54",
  "checkin-4month": "TP58",
  "thank-you": "TP61",
  "payment-failed-alert": "Stage 3b",
  "password-reset": "Stage 5",
  "doctor-application-failed-alert": "Doctor form",
  "data-request-alert": "TP72",
  "new-appointment": "TP47",
  "intake-reminder": "TP46",
  "doctor-onboarding": "Stage 7c",
};

type Written = "en" | "af";

export type TranslationStatus = "written" | "machine-drafted" | "english-only" | "fallback";

/** Afrikaans of every board template is machine-drafted for the translator. */
const AF_DRAFTED = new Set<EmailTemplate>([
  "results",
  "welcome",
  "reminder-offer",
  "checkin-6week",
  "checkin-4month",
  "thank-you",
  "password-reset",
  "intake-reminder",
]);

const ENGLISH_ONLY = new Set<EmailTemplate>([
  "meet-doctor",
  "payment-failed-alert",
  "doctor-application-failed-alert",
  "data-request-alert",
  "new-appointment",
  "doctor-onboarding",
]);

// ── Fields per template ───────────────────────────────────────────

const req = (kind: FieldSpec["kind"]): FieldSpec => ({ kind, required: true });
const opt = (kind: FieldSpec["kind"]): FieldSpec => ({ kind, required: false });

/** The allowlist: the only fields each template accepts. */
export const TEMPLATE_FIELDS: Readonly<Record<EmailTemplate, Readonly<Record<string, FieldSpec>>>> = {
  "ses-test": {},
  "blanket-kept": {},
  results: { joinUrl: req("url") },
    // Hermi's card shows only when WHATSAPP_NUMBER is set (never a placeholder).
  welcome: { hermiWhatsApp: opt("phone"), confirmUrl: req("url") },
  "meet-doctor": {
    doctorName: req("name"),
    doctorFullName: req("name"),
    town: req("town"),
    doctorLanguages: req("languages"),
    doctorIntro: req("text"),
    feeFrom: req("rand"),
    feeTo: opt("rand"),
    bookingUrl: req("url"),
  },
  "reminder-offer": {
    doctorName: req("name"),
    followUpDate: req("date"),
    followUpTime: req("time"),
    yesUrl: req("url"),
    noUrl: req("url"),
  },
  "checkin-6week": {
    doctorName: req("name"),
    followUpDate: req("date"),
    firstResultsDate: req("date"),
    checkinUrl: req("url"),
  },
  "checkin-4month": {
    doctorName: req("name"),
    firstResultsDate: req("date"),
    checkinUrl: req("url"),
  },
  "thank-you": { findingsMonth: req("month"), feedbackUrl: req("url") },
  // To Busi only, never to her. The failed-payment alert takes no fields. The
  // two webhook alerts (a paid charge for a visitor we no longer hold, an inbox
  // event given up after five tries) carry the Paystack reference and the inbox
  // id, and nothing else: no email, no name, no health data.
  "payment-failed-alert": { alertCase: opt("alertCase"), reference: opt("paymentRef"), inboxId: opt("inboxId") },
  // Forgot password (Stage 5): Mandi's own signed, single-use link.
  "password-reset": { resetUrl: req("url") },
  // To Busi only. No fields: nothing about the doctor goes in it.
  "doctor-application-failed-alert": {},
  // To the information officer (TP72). The day it must be answered by; nothing about her.
  "data-request-alert": { answerBy: req("date") },
  // TP47, to the doctor. A pilot ID, a time, two yes/no answers and her private link: never health data.
  "new-appointment": {
    doctorName: req("name"),
    pilotId: req("pilot"),
    appointmentDate: req("date"),
    appointmentTime: req("time"),
    recording: req("flag"),
    intakeReceived: req("flag"),
    summaryUrl: req("url"),
  },
  // TP46, to her, 48 hours before her first appointment when "Before your consultation" isn't done.
  "intake-reminder": {
    doctorName: req("name"),
    appointmentDate: req("date"),
    appointmentTime: req("time"),
    beforeUrl: req("url"),
  },
  // Stage 7c, to the doctor: her surname, her private onboarding link and the day it stops working.
  "doctor-onboarding": {
    doctorName: req("name"),
    onboardingUrl: req("url"),
    expiresOn: req("date"),
  },
};

/**
 * Sample fields for the admin preview and the dev@ test send. Obviously not
 * real: "Sample" names, a +27 00 number, links to the app's own pages.
 */
export function sampleParams(template: EmailTemplate, origin: string): EmailParams {
  const o = origin.replace(/\/$/, "");
  const samples: Record<EmailTemplate, EmailParams> = {
    "ses-test": {},
    "blanket-kept": {},
    results: { joinUrl: `${o}/join` },
    welcome: { hermiWhatsApp: "+27000000000", confirmUrl: `${o}/my-journey` },
    "meet-doctor": {
      doctorName: "Sample",
      doctorFullName: "Sam Sample",
      town: "Sampletown",
      doctorLanguages: "English,Afrikaans",
      doctorIntro: "Two sentences from the doctor, in their own words, go here.",
      feeFrom: "600",
      feeTo: "800",
      bookingUrl: `${o}/my-journey/doctor`,
    },
    "reminder-offer": {
      doctorName: "Sample",
      followUpDate: "2027-02-18",
      followUpTime: "18:00",
      yesUrl: `${o}/my-journey/reminders`,
      noUrl: `${o}/my-journey`,
    },
    "checkin-6week": {
      doctorName: "Sample",
      followUpDate: "2027-02-18",
      firstResultsDate: "2026-12-10",
      checkinUrl: `${o}/questionnaire`,
    },
    "checkin-4month": {
      doctorName: "Sample",
      firstResultsDate: "2026-12-10",
      checkinUrl: `${o}/questionnaire`,
    },
    "thank-you": { findingsMonth: "2027-05", feedbackUrl: `${o}/check-in/questions` },
    "payment-failed-alert": {},
    "password-reset": { resetUrl: `${o}/signin/reset?token=SampleToken123` },
    "doctor-application-failed-alert": {},
    "data-request-alert": { answerBy: "2027-01-13" },
    "new-appointment": {
      doctorName: "Sample",
      pilotId: "P-0142",
      appointmentDate: "2027-01-07",
      appointmentTime: "18:00",
      recording: "yes",
      intakeReceived: "no",
      summaryUrl: `${o}/d/${"0".repeat(64)}`,
    },
    "intake-reminder": {
      doctorName: "Sample",
      appointmentDate: "2027-01-07",
      appointmentTime: "18:00",
      beforeUrl: `${o}/my-journey/doctor/before`,
    },
    "doctor-onboarding": {
      doctorName: "Sample",
      onboardingUrl: `${o}/d/welcome/${"0".repeat(64)}`,
      expiresOn: "2027-01-07",
    },
  };
  return samples[template];
}

// ── Copy ──────────────────────────────────────────────────────────

type FooterKey = "stop" | "privacy" | "membership" | "emails";

interface Copy {
  subject: string;
  preheader: string;
  banner?: { label?: string; variant?: "warm" | "thanks" };
  blocks: Block[];
  footer: { lead?: string; links: FooterKey[] };
}

const h = (text: string): Block => ({ kind: "heading", text });
const p = (text: string): Block => ({ kind: "p", text });
const lead = (text: string): Block => ({ kind: "p", text, tone: "lead" });
const small = (text: string): Block => ({ kind: "p", text, tone: "small" });
const steps = (items: string[], isSmall = false): Block => ({ kind: "steps", items, small: isSmall });
const card = (...blocks: Block[]): Block => ({ kind: "card", blocks });
const btn = (label: string, href: string): Block => ({ kind: "button", label, href });
const btn2 = (label: string, href: string): Block => ({ kind: "button", label, href, variant: "secondary" });

const FOOTER_LABELS: Record<Written, Record<FooterKey, string> & { crisis: string }> = {
  en: {
    stop: "Stop these emails",
    privacy: "Privacy",
    membership: "Manage membership",
    emails: "Manage what we send you",
    crisis: `In crisis: SADAG ${SADAG_NUMBER}`,
  },
  // MACHINE-DRAFTED: for the translator.
  af: {
    stop: "Stop hierdie e-posse",
    privacy: "Privaatheid",
    membership: "Bestuur lidmaatskap",
    emails: "Bestuur wat ons vir jou stuur",
    crisis: `In nood: SADAG ${SADAG_NUMBER}`,
  },
};

/** Where the footer links go. Stop and manage go to a placeholder until Stage 8 builds My reminders. */
export const FOOTER_PATHS: Readonly<Record<FooterKey, string>> = {
  stop: "/email-preferences",
  emails: "/email-preferences",
  privacy: "/privacy",
  membership: "/my-journey/me",
};

const COPY: Record<EmailTemplate, Partial<Record<Written, Copy>> & { en: Copy }> = {
  "ses-test": {
    en: {
      subject: "Mandi test email",
      preheader: "A test from the Mandi platform.",
      blocks: [
        p("Hello,"),
        p("This is a test from the Mandi platform, sent through Amazon SES in Cape Town.\nIf it reached your inbox, sending works."),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
    af: {
      subject: "Mandi-toetse-pos",
      preheader: "'n Toets van die Mandi-platform.",
      blocks: [
        p("Hallo,"),
        p("Hierdie is 'n toets van die Mandi-platform, gestuur deur Amazon SES in Kaapstad.\nAs dit in jou inkassie beland het, werk die stuur."),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
  },
  "blanket-kept": {
    en: {
      subject: "Your Mandi blanket is waiting",
      preheader: "It's waiting for you on Mandi.",
      blocks: [
        p("Hello,"),
        p("Thank you for stitching your blanket with us.\nIt's waiting for you on Mandi, along with the full questionnaire and a place on the journey whenever you're ready."),
        p("Find it at https://joinmandi.com"),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
    af: {
      subject: "Jou Mandi-kombers wag vir jou",
      preheader: "Dit wag vir jou op Mandi.",
      blocks: [
        p("Hallo,"),
        p("Dankie dat jy jou kombers saam met ons gestik het.\nDit wag vir jou op Mandi, saam met die volle vraelys en 'n plek op die reis wanneer jy ook al gereed is."),
        p("Kry dit by https://joinmandi.com"),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
  },

  // TP22b · M10. Sent from /roadmap with her four-page PDF attached (Stage 4, src/server/actions/results-email.ts).
  results: {
    en: {
      subject: "Your Mandi results are here",
      preheader: "Your blanket, doctor summary and tips for the conversation.",
      banner: { label: "My-Mandi-results.pdf attached" },
      blocks: [
        h("Here are your results"),
        p("Thank you for taking the time to answer honestly. One PDF is attached: your blanket, your doctor summary, tips for the conversation with your doctor, and more about the areas that weigh on you most. Keep it, print it, share it with someone you love."),
        card(
          lead("Taking it to your doctor"),
          steps(
            [
              "Ask for a longer appointment if you can, and say it's about menopause. Bring your medicines, or photos of the boxes.",
              "Show the first page of your summary. It saves you starting from scratch.",
              "Say out loud what you think is going on, and what matters most to you. Pages 3 and 4 have questions to ask and what your doctor may ask you.",
            ],
            true,
          ),
        ),
        lead("Want someone to walk with you?"),
        p("Join Mandi and we match you with a Mandi-educated doctor who reads your story first and helps you claim from your medical aid. You also get your daily diary, Menopause 101 and check-ins that show what's changing."),
        btn("See what joining includes", "{joinUrl}"),
      ],
      footer: {
        lead: "You're getting this because you asked for your results and agreed to hear from Mandi.",
        links: ["stop", "privacy"],
      },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Jou Mandi-uitslae is hier",
      preheader: "Jou kombers, dokter-opsomming en wenke vir die gesprek.",
      banner: { label: "My-Mandi-uitslae.pdf aangeheg" },
      blocks: [
        h("Hier is jou uitslae"),
        p("Dankie dat jy die tyd geneem het om eerlik te antwoord. Een PDF is aangeheg: jou kombers, jou dokter-opsomming, wenke vir die gesprek met jou dokter, en meer oor die areas wat die swaarste op jou weeg. Hou dit, druk dit, deel dit met iemand vir wie jy lief is."),
        card(
          lead("Neem dit na jou dokter"),
          steps(
            [
              "Vra vir 'n langer afspraak as jy kan, en sê dit gaan oor menopouse. Bring jou medisyne saam, of foto's van die bokse.",
              "Wys die eerste bladsy van jou opsomming. Dit spaar jou om van voor af te begin.",
              "Sê hardop wat jy dink aangaan, en wat vir jou die belangrikste is. Bladsye 3 en 4 het vrae om te vra en wat jou dokter jou dalk sal vra.",
            ],
            true,
          ),
        ),
        lead("Wil jy hê iemand moet saam met jou stap?"),
        p("Sluit by Mandi aan en ons koppel jou aan 'n Mandi-opgeleide dokter wat eers jou storie lees en jou help om van jou mediese fonds te eis. Jy kry ook jou daaglikse dagboek, Menopouse 101 en opvolgsessies wat wys wat verander."),
        btn("Kyk wat aansluiting insluit", "{joinUrl}"),
      ],
      footer: {
        lead: "Jy kry hierdie e-pos omdat jy vir jou uitslae gevra het en ingestem het om van Mandi te hoor.",
        links: ["stop", "privacy"],
      },
    },
  },

  // TP22, TP36 · M15, M16. One email welcomes her and confirms her address.
  welcome: {
    en: {
      subject: "Welcome to Mandi. We're so glad you're here.",
      preheader: "Here's what the next few months look like.",
      blocks: [
        h("Welcome to Mandi"),
        p("Your membership has started. From here on, you don't have to work this out alone."),
        steps([
          "**Within 48 hours** we match you with a doctor who speaks your language.",
          "**We email you** your doctor's name, photo and a calendar to pick a time.",
          "**Your first appointment:** 30 minutes online, from 5 January.",
          "**Six weeks later:** a follow-up appointment, and your blanket again.",
        ]),
        card(p("**Meet Hermi, your person at Mandi.** Message her on WhatsApp on {hermiWhatsApp} about booking, your medical aid or what happens next. Hermi isn't a doctor: health questions go to your doctor.")),
        small("Your doctor's own fee is paid to their practice, or through your medical aid."),
        btn("Confirm my email and go to my Mandi", "{confirmUrl}"),
      ],
      footer: { lead: "Questions? Just reply.", links: ["membership", "privacy"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Welkom by Mandi. Ons is so bly jy is hier.",
      preheader: "Só lyk die volgende paar maande.",
      blocks: [
        h("Welkom by Mandi"),
        p("Jou lidmaatskap het begin. Van nou af hoef jy dit nie alleen uit te pluis nie."),
        steps([
          "**Binne 48 uur** koppel ons jou aan 'n dokter wat jou taal praat.",
          "**Ons e-pos jou** jou dokter se naam, foto en 'n kalender om 'n tyd te kies.",
          "**Jou eerste afspraak:** 30 minute aanlyn, vanaf 5 Januarie.",
          "**Ses weke later:** 'n opvolgafspraak, en weer jou kombers.",
        ]),
        card(p("**Ontmoet Hermi, jou persoon by Mandi.** Stuur vir haar 'n WhatsApp op {hermiWhatsApp} oor bespreking, jou mediese fonds of wat volgende gebeur. Hermi is nie 'n dokter nie: gesondheidsvrae gaan na jou dokter.")),
        small("Jou dokter se eie fooi word aan hul praktyk betaal, of deur jou mediese fonds."),
        btn("Bevestig my e-pos en gaan na my Mandi", "{confirmUrl}"),
      ],
      footer: { lead: "Vrae? Antwoord sommer op hierdie e-pos.", links: ["membership", "privacy"] },
    },
  },

  // TP37 · M18. English only, in Mandi's voice, signed by Mandi like every
  // email (Busi, 30 Nov). Recording is part of every pilot appointment, so step 1
  // offers no opt-out (same words as /my-journey/doctor/recording). The board's doctor
  // photo is left out: the logo is the only remote image an email may load.
  "meet-doctor": {
    en: {
      subject: "Meet your Mandi doctor, Dr {doctorName}",
      preheader: "Three small steps and you're booked.",
      blocks: [
        p("Hello,"),
        p("We've matched you with **Dr {doctorFullName}**, a GP in {town} trained in menopause care, who speaks {doctorLanguages}."),
        { kind: "p", text: "{doctorIntro}", italic: true },
        steps([
          "Read how your consultation is voice-recorded. Because we are in a pilot, every appointment is recorded.",
          "Pick a day and time in Dr {doctorName}'s calendar.",
          "Answer a few questions so Dr {doctorName} is ready for you.",
        ]),
        btn("Choose my time", "{bookingUrl}"),
        small("Dr {doctorName}'s fee is about {fee} for the first 30 minutes, paid to the practice. Your medical aid may cover part of it, and Dr {doctorName} will help you claim."),
        p("Warmly,\nMandi"),
      ],
      footer: { lead: "Can't find a time within two weeks? Reply and we'll help.", links: ["privacy"] },
    },
  },

  // TP52 · M25. The medicine is never named.
  "reminder-offer": {
    en: {
      subject: "Would a little reminder help?",
      preheader: "Only if you'd like one. You choose.",
      blocks: [
        h("Would a little reminder help?"),
        p("After your appointment, you and Dr {doctorName} agreed on a plan. Many women tell us the hardest part is remembering it on busy days."),
        p("If it helps, we can send you a short text on the days you need it. It will never say what it's for, so it stays private even if someone else sees your phone."),
        card(small("**Your follow-up** with Dr {doctorName} is on {followUpDay} at {followUpTime}. We'll remind you of that too.")),
        btn("Yes, remind me", "{yesUrl}"),
        btn2("No, thank you", "{noUrl}"),
      ],
      footer: {
        lead: "Change or stop reminders any time under Me. Questions about your treatment? Contact Dr {doctorName}'s practice.",
        links: [],
      },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Sal 'n klein herinnering help?",
      preheader: "Net as jy een wil hê. Jy kies.",
      blocks: [
        h("Sal 'n klein herinnering help?"),
        p("Ná jou afspraak het jy en dr. {doctorName} op 'n plan ooreengekom. Baie vroue sê vir ons die moeilikste deel is om dit op besige dae te onthou."),
        p("As dit help, kan ons vir jou 'n kort SMS stuur op die dae wat jy dit nodig het. Dit sal nooit sê waarvoor dit is nie, so dit bly privaat selfs as iemand anders jou foon sien."),
        card(small("**Jou opvolgafspraak** met dr. {doctorName} is op {followUpDay} om {followUpTime}. Ons sal jou ook daaraan herinner.")),
        btn("Ja, herinner my", "{yesUrl}"),
        btn2("Nee, dankie", "{noUrl}"),
      ],
      footer: {
        lead: "Verander of stop herinneringe enige tyd onder Ek. Vrae oor jou behandeling? Kontak dr. {doctorName} se praktyk.",
        links: [],
      },
    },
  },

  // TP54 · M26.
  "checkin-6week": {
    en: {
      subject: "Six weeks in: time for your new blanket",
      preheader: "Ten minutes before your follow-up on {followUpWeekday}.",
      blocks: [
        h("Let's see what has changed"),
        p("Your follow-up with Dr {doctorName} is on {followUpDay}. Before then, answer the same questions as in {firstResultsMonth} and see your two blankets side by side."),
        p("Dr {doctorName} will see your new blanket before you talk, so your follow-up starts where you are now."),
        btn("Make my new blanket", "{checkinUrl}"),
        small("About ten minutes. If you don't get to it, we'll send one gentle reminder on {reminderWeekday}."),
      ],
      footer: { links: ["emails"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Ses weke later: tyd vir jou nuwe kombers",
      preheader: "Tien minute voor jou opvolgafspraak op {followUpWeekday}.",
      blocks: [
        h("Kom ons kyk wat het verander"),
        p("Jou opvolgafspraak met dr. {doctorName} is op {followUpDay}. Beantwoord voor dan dieselfde vrae as in {firstResultsMonth} en sien jou twee komberse langs mekaar."),
        p("Dr. {doctorName} sal jou nuwe kombers sien voordat julle praat, so jou opvolgafspraak begin waar jy nou is."),
        btn("Maak my nuwe kombers", "{checkinUrl}"),
        small("Omtrent tien minute. As jy nie daarby uitkom nie, stuur ons een sagte herinnering op {reminderWeekday}."),
      ],
      footer: { links: ["emails"] },
    },
  },

  // TP58 · M28.
  "checkin-4month": {
    en: {
      subject: "Four months together",
      preheader: "Your last check-in in the first Mandi circle.",
      blocks: [
        h("Four months together"),
        p("It has been four months since you first sat down with Dr {doctorName}. This is your last check-in as one of the first women in the Mandi circle, and it's the one we look forward to most."),
        p("The same questions, plus three short ones about how Mandi has been for you. Then you'll see your blankets from {firstResultsMonth} to now."),
        btn("Make my four-month blanket", "{checkinUrl}"),
        small("About ten minutes. One gentle reminder in three days."),
      ],
      footer: { links: ["emails"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Vier maande saam",
      preheader: "Jou laaste opvolgsessie in die eerste Mandi-kring.",
      blocks: [
        h("Vier maande saam"),
        p("Dit is vier maande sedert jy die eerste keer by dr. {doctorName} gesit het. Dit is jou laaste opvolgsessie as een van die eerste vroue in die Mandi-kring, en dit is die een waarna ons die meeste uitsien."),
        p("Dieselfde vrae, plus drie kort vrae oor hoe Mandi vir jou was. Dan sien jy jou komberse van {firstResultsMonth} tot nou."),
        btn("Maak my vier-maande-kombers", "{checkinUrl}"),
        small("Omtrent tien minute. Een sagte herinnering oor drie dae."),
      ],
      footer: { links: ["emails"] },
    },
  },

  // TP61 · M29.
  "thank-you": {
    en: {
      subject: "Thank you. You helped start something.",
      preheader: "A note from all of us at Mandi.",
      banner: { label: "The first Mandi circle", variant: "thanks" },
      blocks: [
        h("Thank you for trusting us with your story"),
        p("You were one of the very first women to walk this road with Mandi. You answered honestly when it wasn't easy, you came back, and you let us learn alongside you."),
        p("Because of you, the next woman who feels lost will find a doctor who listens a little sooner. That's yours to be proud of."),
        p("You'll always be part of this circle. Your membership carries on until you choose to stop, and everything you've made stays with you. In {findingsMonth} we'll share what we learned together, without any names."),
        btn("Tell us how we can do better", "{feedbackUrl}"),
        p("With love and gratitude,\nMandi"),
      ],
      footer: { links: ["membership", "privacy"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Dankie. Jy het gehelp om iets te begin.",
      preheader: "'n Briefie van ons almal by Mandi.",
      banner: { label: "Die eerste Mandi-kring", variant: "thanks" },
      blocks: [
        h("Dankie dat jy ons met jou storie vertrou het"),
        p("Jy was een van die heel eerste vroue wat hierdie pad saam met Mandi gestap het. Jy het eerlik geantwoord toe dit nie maklik was nie, jy het teruggekom, en jy het ons saam met jou laat leer."),
        p("Danksy jou sal die volgende vrou wat verlore voel 'n bietjie gouer 'n dokter kry wat luister. Dit is iets om op trots te wees."),
        p("Jy sal altyd deel van hierdie kring wees. Jou lidmaatskap gaan voort totdat jy besluit om te stop, en alles wat jy gemaak het, bly by jou. In {findingsMonth} sal ons deel wat ons saam geleer het, sonder enige name."),
        btn("Sê vir ons hoe ons beter kan doen", "{feedbackUrl}"),
        p("Met liefde en dankbaarheid,\nMandi"),
      ],
      footer: { links: ["membership", "privacy"] },
    },
  },
  // Internal: to Busi only (Stage 3b), never to her. English only.
  // The wording per alertCase is in PAYMENT_ALERT_COPY; no alertCase is "failed".
  "payment-failed-alert": {
    en: {
      subject: "{alertSubject}",
      preheader: "{alertPreheader}",
      blocks: [
        p("Hello,"),
        p("{alertLine}"),
        p("Paystack reference: {reference}"),
        p("Payment inbox id: {inboxId}"),
        p("{alertWhere}"),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
  },

  // Internal: to Busi only, never to the doctor. English only.
  "doctor-application-failed-alert": {
    en: {
      subject: "A doctor application didn't save",
      preheader: "The doctor form on joinmandi.com failed.",
      blocks: [
        p("Hello,"),
        p("Someone tried to apply to the Mandi doctor panel on joinmandi.com just now, and the application didn't save. They were asked to try again or to email us."),
        p("The error code is in the app's logs, on the line starting [doctor-application]. This email holds nothing about them on purpose."),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
  },

  // Internal: to the information officer only (TP72). English only.
  "data-request-alert": {
    en: {
      subject: "A data request has been open 25 days",
      preheader: "It must be answered by {answerBy}.",
      blocks: [
        p("Hello,"),
        p("A member asked for her data through My privacy 25 days ago, and the request is still open. POPIA gives us 30 days: please answer it by {answerBy}."),
        p("The request is in care.data_requests. This email holds nothing about her on purpose."),
        p("Mandi"),
      ],
      footer: { links: ["privacy"] },
    },
  },

  // TP47 · board 11, to the doctor only. English only. Her real C4 answer
  // (the board's sample "No. Do not record" is from an older version).
  "new-appointment": {
    en: {
      subject: "New Mandi appointment: {pilotId}, {appointmentShort} {appointmentTime}",
      preheader: "Her summary is ready for you to read before you talk.",
      blocks: [
        p("Hello Dr {doctorName},"),
        p("A Mandi member has an appointment with you. Her summary is ready for you to read before you talk."),
        card(
          p("**Pilot ID:** {pilotId}"),
          p("**When:** {appointmentDay}, {appointmentTime}, online"),
          p("**Voice recording (C4):** {recordingText}"),
          p("**Before-consultation answers:** {intakeText}"),
        ),
        btn("Open her summary", "{summaryUrl}"),
        small("This link is for you only: please don't forward it. It stops working if she stops sharing her summary with you."),
        p("Thank you,\nMandi"),
      ],
      footer: { lead: "Questions? Just reply.", links: ["privacy"] },
    },
  },

  // TP46 · 48 hours before her first appointment, only if she hasn't answered.
  "intake-reminder": {
    en: {
      subject: "Help Dr {doctorName} get ready for you",
      preheader: "Five minutes now, before your appointment on {appointmentDay}.",
      blocks: [
        p("Hello,"),
        p("Your appointment with Dr {doctorName} is on {appointmentDay} at {appointmentTime}. A few questions now means your 30 minutes are about you, not forms."),
        btn("Answer the questions", "{beforeUrl}"),
        small("It's optional, and only your doctor sees your answers."),
        p("Warmly,\nMandi"),
      ],
      footer: { lead: "Questions? Just reply.", links: ["privacy"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Help Dr {doctorName} om reg te wees vir jou",
      preheader: "Vyf minute nou, voor jou afspraak op {appointmentDay}.",
      blocks: [
        p("Hallo,"),
        p("Jou afspraak met Dr {doctorName} is op {appointmentDay} om {appointmentTime}. 'n Paar vrae nou beteken jou 30 minute gaan oor jou, nie oor vorms nie."),
        btn("Beantwoord die vrae", "{beforeUrl}"),
        small("Dit is opsioneel, en net jou dokter sien wat jy invul."),
        p("Hartlik,\nMandi"),
      ],
      footer: { lead: "Vrae? Antwoord sommer op hierdie e-pos.", links: ["privacy"] },
    },
  },

  // Stage 7c, to the doctor only. English only. Not drawn on a board.
  "doctor-onboarding": {
    en: {
      subject: "Welcome to Mandi, Dr {doctorName}: your details",
      preheader: "About 10 minutes, saved as you go.",
      blocks: [
        p("Hello Dr {doctorName},"),
        p("Welcome to Mandi. Before we set you live, we'd like to know how you work: a few words about you for the women you'll see, how they book, your fees, and what you'd like to know before you meet them."),
        p("It takes about 10 minutes. Everything is saved as you go, and you can come back to the link any time until we set you live."),
        btn("Fill in my details", "{onboardingUrl}"),
        small("This link is for you only: please don't forward it. It works until {expiresDay}. If it stops working, just reply and we'll send a new one."),
        p("Thank you,\nMandi"),
      ],
      footer: { lead: "Questions? Just reply.", links: ["privacy"] },
    },
  },

  // Stage 5 · forgot password, to members and staff. Not drawn on a board.
  "password-reset": {
    en: {
      subject: "Choose a new Mandi password",
      preheader: "The link works for one hour.",
      blocks: [
        h("Choose a new password"),
        p("Someone asked to reset the password for your Mandi account. If it was you, choose a new one here. The link works once, for one hour."),
        btn("Choose my new password", "{resetUrl}"),
        small("Didn't ask for this? You can ignore this email. Your password stays the same."),
      ],
      footer: { lead: "Questions? Just reply.", links: ["privacy"] },
    },
    // MACHINE-DRAFTED: for the translator.
    af: {
      subject: "Kies 'n nuwe Mandi-wagwoord",
      preheader: "Die skakel werk vir een uur.",
      blocks: [
        h("Kies 'n nuwe wagwoord"),
        p("Iemand het gevra om die wagwoord vir jou Mandi-rekening te herstel. As dit jy was, kies hier 'n nuwe een. Die skakel werk een keer, vir een uur."),
        btn("Kies my nuwe wagwoord", "{resetUrl}"),
        small("Het jy nie hiervoor gevra nie? Dan kan jy hierdie e-pos ignoreer. Jou wagwoord bly dieselfde."),
      ],
      footer: { lead: "Vrae? Antwoord sommer op hierdie e-pos.", links: ["privacy"] },
    },
  },
};

// ── Rendering ─────────────────────────────────────────────────────

export interface EmailContext {
  /** The app's origin (APP_URL): footer links, the logo, and where field links may point. */
  origin: string;
}

export interface RenderedEmail {
  /** Display name only; the address is the mailer's (MAIL_FROM_ADDRESS). Always "Mandi": the team is not front-facing. */
  fromName: string;
  subject: string;
  preheader: string;
  html: string;
  text: string;
  /** For the List-Unsubscribe header. */
  unsubscribeUrl: string;
  /** The language the email is actually written in. */
  written: Written;
  status: TranslationStatus;
}

export function isEmailTemplate(value: string): value is EmailTemplate {
  return (EMAIL_TEMPLATES as readonly string[]).includes(value);
}

export function isEmailLanguage(value: string): value is EmailLanguage {
  return (EMAIL_LANGUAGES as readonly string[]).includes(value);
}

/** The language a template is written in: af stays af where the template has it, everything else is en. */
export function writtenLanguage(lang: string, template?: EmailTemplate): Written {
  if (lang !== "af") return "en";
  if (template && !COPY[template].af) return "en";
  return "af";
}

export function translationStatus(template: EmailTemplate, lang: string): TranslationStatus {
  if (lang === "en") return "written";
  if (ENGLISH_ONLY.has(template)) return "english-only";
  if (lang === "af") return AF_DRAFTED.has(template) ? "machine-drafted" : "written";
  return "fallback";
}

/** The team's payment alert, per case. "failed" is the original Stage 3b alert, word for word. */
const PAYMENT_ALERT_COPY: Record<PaymentAlertCase, { subject: string; preheader: string; line: string; where: string }> = {
  failed: {
    subject: "A Mandi payment didn't go through",
    preheader: "A card payment failed on Paystack.",
    line: "A card payment for a Mandi membership didn't go through just now. Her journey shows the payment as failed, and nothing was taken.",
    where: "The details are in the Paystack dashboard, under Transactions. This email holds nothing about her on purpose.",
  },
  no_visitor: {
    subject: "A Mandi payment came in for someone we no longer hold",
    preheader: "A paid charge on Paystack names a visitor Mandi doesn't have.",
    line: "A card payment for a Mandi membership went through on Paystack, but it names a visitor Mandi no longer holds: her data was deleted, or staging was reset. Mandi recorded nothing for it.",
    where: "Look the reference up in the Paystack dashboard, under Transactions, and refund it or cancel the subscription there if it shouldn't continue. This email holds only the Paystack reference and the inbox id, nothing about her.",
  },
  gave_up: {
    subject: "A Mandi payment event couldn't be processed",
    preheader: "Paystack sent it, and five tries failed.",
    line: "Paystack sent Mandi a payment event, and processing it failed five times, so Mandi has stopped retrying it. Her journey may not show this payment.",
    where: "Look the reference up in the Paystack dashboard, under Transactions. The error code is in the app's logs, on the line starting [payments] inbox. This email holds only the Paystack reference and the inbox id, nothing about her.",
  },
};

/** Board placeholders worked out from the fields, in her language. */
function vars(written: Written, f: EmailParams, template: EmailTemplate): Record<string, string> {
  const v: Record<string, string> = { ...f };
  if (template === "payment-failed-alert") {
    const c = PAYMENT_ALERT_COPY[(f.alertCase as PaymentAlertCase | undefined) ?? "failed"];
    Object.assign(v, { alertSubject: c.subject, alertPreheader: c.preheader, alertLine: c.line, alertWhere: c.where });
  }
  if (f.followUpDate) {
    v.followUpDay = dayAndDate(written, f.followUpDate);
    v.followUpWeekday = weekday(written, f.followUpDate);
    v.reminderWeekday = weekday(written, f.followUpDate, -1);
  }
  if (f.firstResultsDate) v.firstResultsMonth = monthName(written, f.firstResultsDate);
  if (f.findingsMonth) v.findingsMonth = monthAndYear(written, f.findingsMonth);
  if (f.hermiWhatsApp) v.hermiWhatsApp = phoneForDisplay(f.hermiWhatsApp);
  if (f.doctorLanguages) v.doctorLanguages = listInEnglish(f.doctorLanguages.split(",").map((s) => s.trim()));
  if (f.appointmentDate) {
    v.appointmentDay = dayAndDate(written, f.appointmentDate);
    v.appointmentShort = shortDayAndDate(written, f.appointmentDate);
  }
  if (f.recording) v.recordingText = f.recording === "yes" ? "Yes, she agreed to voice recording" : "Not given yet: please ask her before you start";
  if (f.intakeReceived) v.intakeText = f.intakeReceived === "yes" ? "Received" : "Not yet";
  if (f.expiresOn) v.expiresDay = dayAndDate(written, f.expiresOn);
  if (f.feeFrom) v.fee = f.feeTo && f.feeTo !== f.feeFrom ? `R${f.feeFrom} to R${f.feeTo}` : `R${f.feeFrom}`;
  return v;
}

function fill(text: string, v: Record<string, string>): string {
  return text.replace(/\{([A-Za-z]+)\}/g, (_, key: string) => {
    const value = v[key];
    if (value === undefined) throw new Error(`Template field not set: ${key}`);
    return value;
  });
}

function fillBlock(b: Block, v: Record<string, string>): Block {
  switch (b.kind) {
    case "heading":
    case "p":
      return { ...b, text: fill(b.text, v) };
    case "steps":
      return { ...b, items: b.items.map((i) => fill(i, v)) };
    case "button":
      return { ...b, label: fill(b.label, v), href: fill(b.href, v) };
    case "card":
      return { ...b, blocks: b.blocks.map((x) => fillBlock(x, v)) };
  }
}

/** Every {placeholder} a block uses. */
function placeholders(b: Block): string[] {
  const texts: string[] = [];
  const walk = (x: Block) => {
    if (x.kind === "heading" || x.kind === "p") texts.push(x.text);
    else if (x.kind === "steps") texts.push(...x.items);
    else if (x.kind === "button") texts.push(x.label, x.href);
    else if (x.kind === "card") x.blocks.forEach(walk);
  };
  walk(b);
  return texts.flatMap((t) => (t.match(/\{[A-Za-z]+\}/g) ?? []).map((m) => m.slice(1, -1)));
}

/** A block that needs an optional field she doesn't have (Hermi's card without a number) is left out. */
function needsMissing(b: Block, template: EmailTemplate, fields: EmailParams): boolean {
  const spec = TEMPLATE_FIELDS[template];
  return placeholders(b).some((name) => spec[name]?.required === false && !fields[name]);
}

/**
 * Renders one email. Throws `EmailParamsError` if the fields are not exactly
 * what the template allows; the error names fields, never values.
 */
export function renderEmail(
  template: EmailTemplate,
  lang: string,
  params: unknown,
  ctx: EmailContext,
): RenderedEmail {
  const origin = ctx.origin.replace(/\/$/, "");
  const fields = assertFields(TEMPLATE_FIELDS[template], params, { origin });
  const written = writtenLanguage(lang, template);
  const copy = COPY[template][written] ?? COPY[template].en;
  const v = vars(written, fields, template);
  const labels = FOOTER_LABELS[written];
  const links: FooterLink[] = copy.footer.links.map((k) => ({ label: labels[k], href: `${origin}${FOOTER_PATHS[k]}` }));

  const layout: LayoutEmail = {
    lang: written,
    subject: fill(copy.subject, v),
    preheader: fill(copy.preheader, v),
    banner: { label: copy.banner?.label, variant: copy.banner?.variant ?? "warm" },
    logo: { src: `${origin}/brand/mandi-v4-logo.png`, alt: "Mandi" },
    blocks: copy.blocks.filter((b) => !needsMissing(b, template, fields)).map((b) => fillBlock(b, v)),
    footer: {
      lead: copy.footer.lead ? fill(copy.footer.lead, v) : undefined,
      links,
      crisis: labels.crisis,
      company: COMPANY_LINE,
    },
  };

  return {
    fromName: FROM_NAME,
    subject: layout.subject,
    preheader: layout.preheader,
    html: renderLayoutHtml(layout),
    text: renderLayoutText(layout),
    unsubscribeUrl: `${origin}${FOOTER_PATHS.stop}`,
    written,
    status: translationStatus(template, lang),
  };
}
