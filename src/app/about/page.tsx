import Portrait from "@/components/site/Portrait";
import SiteFooter from "@/components/site/SiteFooter";
import SiteHeader from "@/components/site/SiteHeader";
import SocialLink from "@/components/site/SocialLink";

const FOUNDERS = [
  {
    name: "Hermi King",
    role: "FOUNDER AND CO-CEO",
    initials: "HK",
    photo: "/team/hermi.jpg",
    lead: "Hermi leads Mandi's story, brand and media, and builds the relationships with the doctors and clinical partners behind it.",
    bio: [
      "A television producer, documentary filmmaker and qualified lawyer, she has produced television since 1997: at Delapse, then for 16 years at Hi MoM, and since 2019 through her own company, MrsKing Productions.",
      "For four years she has followed the global menopause research and clinical community, and kept meeting women who had been told their symptoms were stress or age. That became Meer as Warm Gloede, her four-part documentary for kykNET, and then Mandi.",
    ],
    linkedin: "https://www.linkedin.com/in/hermi-king-064a9623/",
    bar: "linear-gradient(90deg,#FFD66B,#FFAA4F)",
  },
  {
    name: "Evelien Griffioen",
    role: "CO-FOUNDER AND CO-CEO",
    initials: "EG",
    photo: "/team/evelien.jpg",
    lead: "Evelien leads product, service design and strategy: the journey a woman takes through Mandi, from her first question to her doctor's follow-up.",
    bio: [
      "A product strategist and behavioural researcher with more than 15 years of experience across South Africa and Europe. She was Head of Customer Insights and Experience at Yoco, a strategist at Fabrique in the Netherlands, and Senior Consultant and Manager at Claro Partners in Barcelona, where she also mentored at Startupbootcamp.",
      "Since 2012 she has run her own practice, Studio Wolfram. She holds a BSc in Industrial Design Engineering and an MSc in Strategic Product Design (with distinction) from Delft University of Technology, and coaches South Africa's national coastal rowing team.",
    ],
    linkedin: "https://www.linkedin.com/in/eveliengriffioen/",
    bar: "linear-gradient(90deg,#FFAA4F,#F7894F)",
  },
  {
    name: "Busi Ndlovu",
    role: "CO-FOUNDER AND CTO",
    initials: "BN",
    photo: "/team/busi.jpg",
    lead: "Busi leads technology: she designed and built the Mandi platform, and makes sure women's data is handled safely and lawfully.",
    bio: [
      "Already a tech founder: since 2024 she has been CTO of a fintech startup she helped launch to give Uber and Bolt drivers better financial tools. She holds a BSc in Computer Science and Business Computing and a BCom Honours in Information Systems from UCT, and is a research assistant at UCT's Financial Innovation Hub.",
      "A champion of women in tech, she chaired Women in Computer Science at UCT and was General Chair of the ACM Celebration of Women in Computing in Africa. In 2026 she placed third at an international hackathon in France.",
    ],
    linkedin: "https://www.linkedin.com/in/busisiwe-ndlovu-6a21b6258/",
    bar: "linear-gradient(90deg,#F7894F,#C9562F)",
  },
] as const;

const MEDICAL_LEAD = {
  name: "Dr Mary Atkinson",
  role: "MEDICAL LEAD, MANDI DOCTOR PANEL",
  initials: "MA",
  photo: "/team/mary.jpg",
  lead: "Mary leads the Mandi doctor panel. She does not see Mandi patients herself: she guides our doctors and our team, so that everything Mandi does is clinically sound.",
  bio: [
    "Dr Mary Atkinson is a medical doctor, functional medicine specialist, international speaker and educator. She is fellowship-trained and Board Certified in Anti-Ageing & Functional Medicine (George Washington University/A4M), with a particular clinical focus on women’s health, menopause, hormonal health and healthy ageing.",
    "With more than 25 years of experience in healthcare, her career spans clinical medicine, pharmaceutical leadership, clinical research, diagnostics and healthcare management. Before returning to full-time clinical practice, she held senior executive roles at Roche, including Medical Director of Roche Pharmaceuticals South Africa and General Manager of Roche Diabetes Care South Africa, with responsibility across Sub-Saharan Africa. She also served as Head of Roche’s Emerging Markets Project Team, leading strategic initiatives across Africa, Latin America, India, Asia and the Middle East.",
    "Today, Dr Atkinson combines her clinical and executive experience as a clinician, international speaker and educator. Her work focuses particularly on perimenopause, menopause, hormonal and metabolic health, and longevity medicine. She is passionate about translating complex and evolving medical science into clear, practical, evidence-based strategies that enable women to better understand their health and actively shape their long-term health trajectory.",
  ],
  linkedin: "https://www.linkedin.com/in/dr-mary-atkinson-5939913/",
  bar: "linear-gradient(90deg,#C9814F,#7E4126)",
};

const ADVISERS = [
  {
    name: "Dr Chantal Hadfield",
    role: "STRATEGIC ADVISER",
    bio: "Medical doctor and healthcare executive with experience from start-up to corporate across medical schemes, digital health and analytics. She is passionate about value-based care and founded Corvalia Health to help others deliver it.",
    linkedin: "https://www.linkedin.com/in/chantal-lourenco-hadfield/",
    bar: "linear-gradient(90deg,#FFAA4F,#F7894F)",
  },
  {
    name: "Liesel Dower",
    role: "BOARD MEMBER AND INVESTOR",
    bio: "Mandi's first investor and Chairwoman of the Board. She backed the pilot from the start, and is passionate about helping women get the care and support they deserve at every stage of life.",
    linkedin: "https://www.linkedin.com/in/liesel-dower-1325ab152/",
    bar: "linear-gradient(90deg,#F7894F,#C9562F)",
  },
] as const;

const STRIP_COLOURS = [
  "#FFD66B",
  "#F47B4C",
  "#FFAA4F",
  "#C9562F",
  "#FCE79A",
  "#E2805C",
  "#F2C14E",
  "#673C33",
];
const STRIP = Array.from(
  { length: 24 },
  (_, i) => STRIP_COLOURS[(i * 5 + (i % 3)) % STRIP_COLOURS.length],
);

export default function AboutPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-cream font-sans text-brown">
      <div className="relative overflow-clip bg-mandi-hero">
        <span
          aria-hidden
          className="pointer-events-none absolute -left-60 -top-[380px] h-[820px] w-[820px] rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.5)_0%,rgba(255,255,255,0)_70%)]"
        />
        <SiteHeader
          variant="page"
          active="about"
          cta={{ href: "/v4/language", label: "Get my MenoScore" }}
        />

        <section className="relative mx-auto flex max-w-[1200px] flex-col gap-10 px-5 pb-24 pt-10 sm:px-10 sm:pb-28 sm:pt-14 xl:flex-row xl:items-end xl:gap-16">
          <div className="flex min-w-0 flex-col gap-[22px] xl:flex-[999_1_600px]">
            <span className="text-[11px] font-bold tracking-[0.3em] sm:text-xs">
              OUR STORY
            </span>
            <h1 className="font-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-[54px] sm:tracking-[-1.4px] xl:text-[62px] xl:tracking-[-1.8px]">
              Changing menopause care for every South African woman
            </h1>
            <p className="max-w-[640px] text-base font-medium leading-relaxed sm:text-[20px] sm:leading-[1.55]">
              We help women understand what their hormones are doing, in their
              own language, and connect them with doctors trained in menopause
              care. Every answer, shared with her consent, builds South Africa&apos;s
              own picture of women&apos;s hormone health, so care here is shaped by
              our women, not by data from elsewhere.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3.5 rounded-2xl bg-cream p-6 sm:p-7 xl:max-w-[360px] xl:flex-[1_1_320px]">
            <span className="text-[11px] font-bold tracking-[0.22em] text-terra">
              WHY “MANDI”?
            </span>
            <p className="text-[15px] leading-relaxed sm:text-base sm:leading-[1.6]">
              Amanda in Afrikaans, Mandisa in isiXhosa. M for menopause, and a
              friend you can talk to.
            </p>
            <p className="border-t border-[#EBD3BC] pt-3.5 text-sm font-semibold leading-relaxed text-terra">
              Talk to Mandi · Khuluma noMandi · Thetha noMandi · Praat met Mandi
            </p>
          </div>
        </section>
      </div>

      <section className="mx-auto flex max-w-[1200px] flex-col gap-8 px-5 pb-20 pt-20 sm:px-10 sm:pb-24 sm:pt-28 xl:flex-row xl:items-start xl:gap-16">
        <div className="flex flex-col gap-3.5 xl:w-[300px] xl:flex-shrink-0">
          <span className="text-[11px] font-bold tracking-[0.3em] text-terra sm:text-xs">
            HOW IT STARTED
          </span>
          <h2 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px] sm:tracking-[-1px]">
            It all started with a documentary
          </h2>
        </div>

        <div className="flex flex-col gap-[22px] border-l-2 border-flame pl-5 text-[16px] leading-relaxed sm:text-lg sm:leading-[1.75] xl:flex-1 xl:pl-8">
          <p>
            For four years Hermi King followed the global research on menopause,
            and kept meeting women who had been told their symptoms were stress,
            age or something to put up with. That became{" "}
            <em>Meer as Warm Gloede</em>, a four-part documentary for kykNET.
          </p>
          <p>
            The women in it said the same thing in different words: I didn&apos;t
            know this was hormones, and I didn&apos;t know who to ask. The
            national guide every public clinic works from barely mentions
            perimenopause. Too many women leave their jobs at the moment they
            know the most.
          </p>
          <p>
            So we built Mandi. She answers honestly, sees herself on her own
            Mandi blanket, and gets something clear she can act on, with a doctor
            who listens. We start with menopause, and we are building towards a
            lifelong record of a woman&apos;s hormonal health.
          </p>
          <p className="mt-2 text-[22px] font-light leading-snug tracking-[-0.01em] text-[#C9562F] sm:text-[26px] sm:leading-[1.45]">
            Mandi is built for every African woman: in her own language, in her
            own world, and walking beside her.
          </p>
        </div>
      </section>

      <div
        aria-hidden
        className="mx-auto grid max-w-[1200px] gap-1.5 px-5 sm:px-10"
        style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}
      >
        {STRIP.map((background, index) => (
          <span key={index} className="h-3.5 rounded" style={{ background }} />
        ))}
      </div>

      <section className="mx-auto flex max-w-[1200px] flex-col gap-12 px-5 pb-20 pt-24 sm:px-10 sm:pb-20">
        <div className="flex flex-col gap-3.5">
          <span className="text-[11px] font-bold tracking-[0.3em] text-terra sm:text-xs">
            THE FOUNDERS
          </span>
          <h2 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px] sm:tracking-[-1px]">
            Building the care we wish our mothers had
          </h2>
        </div>

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {FOUNDERS.map((founder) => (
            <article key={founder.name} className="flex flex-col gap-3.5">
              <Portrait
                name={founder.name}
                initials={founder.initials}
                photo={founder.photo}
              />
              <span
                aria-hidden
                className="h-1 rounded-full"
                style={{ background: founder.bar }}
              />
              <h3 className="text-xl font-bold sm:text-[22px]">{founder.name}</h3>
              <span className="text-[11px] font-bold tracking-[0.22em] text-terra">
                {founder.role}
              </span>
              <p className="text-base font-semibold leading-[1.55]">
                {founder.lead}
              </p>
              {founder.bio.map((paragraph) => (
                <p key={paragraph} className="text-[15px] leading-relaxed">
                  {paragraph}
                </p>
              ))}
              <SocialLink href={founder.linkedin} name={founder.name} />
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto flex max-w-[1200px] flex-col gap-12 px-5 pb-24 pt-4 sm:px-10 sm:pb-[104px]">
        <div className="flex flex-col gap-3.5">
          <span className="text-[11px] font-bold tracking-[0.3em] text-terra sm:text-xs">
            OUR MEDICAL LEAD
          </span>
          <h2 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px] sm:tracking-[-1px]">
            Guided by a doctor who knows hormones
          </h2>
        </div>

        <div className="grid items-start gap-10 lg:grid-cols-3">
          <article className="flex flex-col gap-3.5">
            <Portrait
              name={MEDICAL_LEAD.name}
              initials={MEDICAL_LEAD.initials}
              photo={MEDICAL_LEAD.photo}
            />
            <span
              aria-hidden
              className="h-1 rounded-full"
              style={{ background: MEDICAL_LEAD.bar }}
            />
            <h3 className="text-xl font-bold sm:text-[22px]">
              {MEDICAL_LEAD.name}
            </h3>
            <span className="text-[11px] font-bold tracking-[0.22em] text-terra">
              {MEDICAL_LEAD.role}
            </span>
            <p className="text-base font-semibold leading-[1.55]">
              {MEDICAL_LEAD.lead}
            </p>
          </article>

          <div className="flex flex-col gap-4 lg:col-span-2 lg:pl-4">
            {MEDICAL_LEAD.bio.map((paragraph) => (
              <p key={paragraph} className="text-[15px] leading-[1.7]">
                {paragraph}
              </p>
            ))}
            <SocialLink href={MEDICAL_LEAD.linkedin} name={MEDICAL_LEAD.name} />
          </div>
        </div>
      </section>

      <section className="bg-[#FFF3E2]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-12 px-5 py-24 sm:px-10 sm:pb-28">
          <div className="flex flex-col gap-3.5">
            <span className="text-[11px] font-bold tracking-[0.3em] text-terra sm:text-xs">
              ADVISERS
            </span>
            <h2 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px] sm:tracking-[-1px]">
              The people keeping us honest
            </h2>
          </div>

          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {ADVISERS.map((adviser) => (
              <article key={adviser.name} className="flex flex-col gap-3">
                <span
                  aria-hidden
                  className="h-1 rounded-full"
                  style={{ background: adviser.bar }}
                />
                <h3 className="mt-1.5 text-lg font-bold sm:text-[19px]">
                  {adviser.name}
                </h3>
                <span className="text-[11px] font-bold tracking-[0.22em] text-terra">
                  {adviser.role}
                </span>
                <p className="text-sm leading-relaxed">{adviser.bio}</p>
                <SocialLink href={adviser.linkedin} name={adviser.name} />
              </article>
            ))}

            <article className="flex flex-col gap-3">
              <span
                aria-hidden
                className="h-1 rounded-full border-t-2 border-dashed border-[#F7A267]"
              />
              <h3 className="mt-1.5 text-lg font-bold sm:text-[19px]">
                More to come
              </h3>
              <span className="text-[11px] font-bold tracking-[0.22em] text-terra">
                2027
              </span>
            </article>
          </div>
        </div>
      </section>

      <section className="bg-mandi-hero">
        <div className="mx-auto flex max-w-[900px] flex-col items-center gap-4 px-5 py-24 text-center sm:px-10 sm:py-28">
          <span className="text-[11px] font-bold tracking-[0.3em] sm:text-xs">
            WITH THANKS
          </span>
          <h2 className="font-display text-[30px] font-extrabold leading-[1.2] tracking-[-0.5px] sm:text-[38px]">
            To every woman who told us her story so that others could be heard
          </h2>
        </div>
      </section>

      <SiteFooter variant="page" />
    </div>
  );
}
