import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { DoctorGone, DoctorShell, DS_BOX, DS_LABEL } from "@/components/doctor/kit";
import PrintButton from "@/components/doctor/PrintButton";
import { answerText } from "@/lib/domain/answers";
import { EXTRA_QUESTIONS } from "@/lib/domain/extra-questions";
import { FAMILY_CHOICES, HORMONE_CHOICES, LAST_TESTS, type IntakeAnswers } from "@/lib/domain/intake";
import type { Translate } from "@/lib/domain/locale-text";
import { longDate, sastTime, shortDate } from "@/lib/domain/member-dates";
import { questions } from "@/lib/domain/questions";
import { symptomName } from "@/lib/domain/results";
import { doctorPageAllowed, openDoctorSummary } from "@/server/doctor-side";
import { memberTranslator } from "@/server/member-text";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true }, referrer: "no-referrer" };

function diaryLabel(item: string, t: Translate): string {
  if (item === "mood" || item === "energy" || item === "sleep") return t(`doctorSide.diaryItem.${item}`);
  const q = questions.find((x) => `q${x.id}` === item);
  return q ? symptomName(t(`questionnaire.${q.textKey}`)) : item;
}

function q54Label(code: string, t: Translate): string {
  const option = questions.find((q) => q.id === 54)?.options?.find((o) => o.value === code);
  return option ? t(`questionnaire.${option.labelKey}`) : code;
}

function IntakeBlock({ a, t }: { a: IntakeAnswers; t: Translate }) {
  const rows: [string, string][] = [];
  const text = (key: "goingOn" | "treatTogether" | "allergies" | "lastPeriod" | "pregnancies" | "motherAge" | "anythingElse") => {
    if (a[key].trim()) rows.push([t(`member.doctor.before.${key}`), a[key]]);
  };
  text("goingOn");
  text("treatTogether");
  const meds = a.medicines.filter((m) => m.name.trim());
  if (meds.length > 0) rows.push([t("member.doctor.before.medicines"), meds.map((m) => [m.name, m.dose, m.often].filter(Boolean).join(", ")).join("; ")]);
  const hormones = HORMONE_CHOICES.filter((h) => a.hormones.includes(h)).map((h) => t(`member.doctor.before.hormone.${h}`));
  if (hormones.length > 0) rows.push([t("member.doctor.before.hormones"), hormones.join(", ")]);
  text("allergies");
  text("lastPeriod");
  text("pregnancies");
  const family = FAMILY_CHOICES.filter((f) => a.family.includes(f)).map((f) => t(`member.doctor.before.familyChoice.${f}`));
  if (family.length > 0) rows.push([t("member.doctor.before.family"), family.join(", ")]);
  text("motherAge");
  const tests = LAST_TESTS.filter((k) => a.lastTests[k]).map((k) => `${t(`member.doctor.before.test.${k}`)} ${a.lastTests[k]}`);
  if (tests.length > 0) rows.push([t("member.doctor.before.lastTests"), tests.join(", ")]);
  if (a.selfPay) rows.push([t("member.doctor.before.medicalAid"), t("doctorSide.selfPay")]);
  else if (a.medicalAid.trim()) rows.push([t("member.doctor.before.medicalAid"), a.medicalAid]);
  // Her doctor's extra questions (7c): only stored while the flag is on, only shown while it is on.
  for (const q of EXTRA_QUESTIONS) {
    const x = a.extra[q.id];
    if (!x) continue;
    const value = [x.choice ? t(`member.doctor.before.extra.choice.${x.choice}`) : "", x.detail ?? ""].filter(Boolean).join(", ");
    if (value) rows.push([t(`member.doctor.before.extra.${q.id}.question`), value]);
  }
  text("anythingElse");
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-brown-soft">{k}</dt>
          <dd className="whitespace-pre-line font-medium text-brown">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** TP48, her summary for her doctor: only what the spec lists, only while the link is live (C3). */
export default async function DoctorSummaryPage({ params }: { params: { token: string } }) {
  const t = memberTranslator("en");
  const forDoctors = t("doctorSide.forDoctors");
  if (!doctorPageAllowed(headers().get("x-forwarded-for"))) {
    return <DoctorGone forDoctors={forDoctors} title={t("doctorSide.rateLimited")} line="" />;
  }
  const s = await openDoctorSummary(params.token);
  if (!s) return <DoctorGone forDoctors={forDoctors} title={t("doctorSide.goneTitle")} line={t("doctorSide.goneLine")} />;

  const answers = s.latest?.answers ?? {};
  const lang = s.language && ["en", "af", "zu", "xh"].includes(s.language) ? t(`doctorSide.language.${s.language}`) : null;
  const meta = [
    s.firstConsultation
      ? t("doctorSide.firstConsultation", { date: `${longDate(s.firstConsultation, "en")} ${sastTime(s.firstConsultation)}` })
      : t("doctorSide.notBooked"),
    s.latest ? t("doctorSide.questionnaire", { date: shortDate(s.latest.at, "en"), language: lang ?? "English" }) : null,
    s.sharedAt ? t("doctorSide.shared", { date: shortDate(s.sharedAt, "en") }) : null,
  ].filter(Boolean);
  const answerCount = s.sections.reduce((n, sec) => n + sec.questions.length, 0);

  return (
    <DoctorShell forDoctors={forDoctors}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-brown">{t("doctorSide.title", { pilot: s.pilot })}</h1>
          <p className="mt-1 text-sm text-brown-deep">{meta.join(" · ")}</p>
        </div>
        <PrintButton label={t("doctorSide.pdf")} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={DS_BOX}>
          <p className={DS_LABEL}>{t("doctorSide.menoscore")}</p>
          {s.score ? (
            <p className="mt-1 flex items-baseline gap-3">
              <span className="text-[40px] font-bold leading-none text-terra">{s.score.menoScore}</span>
              <span className="text-base font-semibold text-brown">{t(`doctorSide.band.${s.score.band}`)}</span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-brown-deep">{t("doctorSide.noAnswers")}</p>
          )}
        </section>
        <section className={DS_BOX}>
          <p className={DS_LABEL}>{t("doctorSide.hardest")}</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {s.hardest.slice(0, 3).map((d) => (
              <li key={d.domain} className="flex justify-between gap-3">
                <span>{t(`questionnaire.domain.${d.domain}.title`)}</span>
                <span className="font-bold text-terra">{d.percent}%</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={DS_BOX}>
          <p className={DS_LABEL}>{t("doctorSide.flags")}</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            <li className="flex justify-between gap-3">
              <span>{t("doctorSide.safety")}</span>
              <span className={s.flags.safety ? "font-bold text-terra" : "text-brown-soft"}>{s.flags.safety ? answerText(questions.find((q) => q.id === 17)!, answers[17], t) : t("doctorSide.noFlag")}</span>
            </li>
            <li className="flex justify-between gap-3">
              <span>{t("doctorSide.q43")}</span>
              <span className={s.flags.q43 ? "font-bold text-terra" : "text-brown-soft"}>{s.flags.q43 ? answerText(questions.find((q) => q.id === 43)!, answers[43], t) : t("doctorSide.noFlag")}</span>
            </li>
            <li className="flex justify-between gap-3">
              <span>{t("doctorSide.q54")}</span>
              <span className={s.flags.q54.length > 0 ? "text-right font-bold text-terra" : "text-brown-soft"}>
                {s.flags.q54.length > 0 ? s.flags.q54.map((c) => q54Label(c, t)).join(", ") : t("doctorSide.noFlag")}
              </span>
            </li>
          </ul>
        </section>
        <section className={DS_BOX}>
          <p className={DS_LABEL}>{t("doctorSide.recording")}</p>
          <p className={`mt-2 text-sm ${s.recordingAt ? "font-semibold text-brown" : "font-bold text-terra"}`}>
            {s.recordingAt ? t("doctorSide.recordingYes", { date: shortDate(s.recordingAt, "en") }) : t("doctorSide.recordingNo")}
          </p>
        </section>
      </div>

      <section className={DS_BOX}>
        <p className={DS_LABEL}>{s.intake ? t("doctorSide.before", { date: shortDate(s.intake.sentAt, "en").toUpperCase() }) : t("doctorSide.beforeNoDate")}</p>
        <div className="mt-3">{s.intake ? <IntakeBlock a={s.intake.answers} t={t} /> : <p className="text-sm text-brown-deep">{t("doctorSide.beforeNone")}</p>}</div>
      </section>

      {s.sooner.length > 0 && (
        <section className={DS_BOX}>
          <p className={DS_LABEL}>{t("doctorSide.sooner")}</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {s.sooner.map((r) => (
              <li key={r.created_at}>
                <span className="font-semibold">{shortDate(r.created_at, "en")} · {t(`member.doctor.sooner.reason.${r.reason}`)}</span>
                {r.note && <span className="text-brown-deep">: {r.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={DS_BOX}>
        <p className={DS_LABEL}>{t("doctorSide.diary")}</p>
        {s.diary.length === 0 ? (
          <p className="mt-2 text-sm text-brown-deep">{t("doctorSide.diaryNone")}</p>
        ) : (
          <>
            <div className="mt-3 flex flex-col gap-2">
              {s.diary.map((row) => (
                <div key={row.item} className="grid grid-cols-[160px_minmax(0,1fr)] items-end gap-3">
                  <span className="truncate text-[13px] text-brown-deep">{diaryLabel(row.item, t)}</span>
                  <div className="flex h-6 items-end gap-[2px]" aria-hidden>
                    {row.values.map((v, i) => (
                      <span
                        key={i}
                        className={`flex-1 rounded-sm ${v === null ? "bg-[#F6E3D1]" : "bg-[#F47B4C]"}`}
                        style={{ height: v === null ? 3 : `${25 + v * 25}%` }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-brown-soft">{t("doctorSide.diaryKey")}</p>
          </>
        )}
      </section>

      <section className={DS_BOX}>
        <p className={DS_LABEL}>{t("doctorSide.answers")}</p>
        {s.sections.length === 0 ? (
          <p className="mt-2 text-sm text-brown-deep">{t("doctorSide.noAnswers")}</p>
        ) : (
          <details className="group mt-3">
            <summary className="cursor-pointer list-none text-sm font-semibold text-terra print:hidden">{t("doctorSide.showAll", { count: answerCount })}</summary>
            <div className="mt-3 flex flex-col gap-4">
              {s.sections.map((sec) => (
                <div key={sec.domain}>
                  <h3 className="text-sm font-bold text-brown">{t(`questionnaire.domain.${sec.domain}.title`)}</h3>
                  <dl className="mt-1 flex flex-col">
                    {sec.questions.map((q) => (
                      <div key={q.id} className="grid gap-x-4 border-b border-[#F6E3D1] py-1.5 text-[13px] md:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
                        <dt className="text-brown-soft">
                          {q.id}. {t(`questionnaire.${q.textKey}`)}
                        </dt>
                        <dd className="font-medium text-brown">{answerText(q, answers[q.id], t)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      <p className="text-[12px] text-brown-soft">{t("doctorSide.footnote")}</p>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-[13px] text-brown-deep">{t("doctorSide.forYouOnly")}</p>
        {s.awaitingOutcome && (
          <Link href={`/d/${params.token}/outcome`} className="rounded-full bg-mandi-button px-5 py-2.5 text-sm font-bold text-brown">
            {t("doctorSide.outcomeButton")}
          </Link>
        )}
      </div>
    </DoctorShell>
  );
}
