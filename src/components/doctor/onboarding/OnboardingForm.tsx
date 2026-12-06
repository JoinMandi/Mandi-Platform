"use client";

/**
 * Stage 7c, A to F: one page, five sections, each saved with "Save and
 * continue". Nothing is required until Submit, which needs the four
 * agreements. Strings arrive ready from the server page (English: the doctor
 * pages are English-only, like 7a's). Presentation and form state only: every
 * save goes through the onboarding Server Actions, which check the link.
 */
import { useCallback, useRef, useState, useTransition } from "react";
import { DoctorPhoto } from "@/components/member/doctor";
import {
  OB_BOX,
  OB_FIELD,
  OB_INPUT,
  OB_LABEL,
  OB_PILL,
  OB_PILL_OFF,
  OB_PILL_ON,
  OB_PRIMARY,
} from "@/components/doctor/onboarding/kit";
import {
  AGREEMENTS,
  HOURS,
  MAIN_LANGUAGES,
  ONBOARDING_BIO_MAX,
  ONBOARDING_SECTIONS,
  OTHER_LANGUAGES,
  PHOTO_MAX_BYTES,
  VIDEO_PLATFORMS,
  currentSection,
  type Agreement,
  type OnboardingIssue,
  type OnboardingSection,
} from "@/lib/domain/doctor-onboarding";
import { EXTRA_QUESTIONS } from "@/lib/domain/extra-questions";
import { lookupKey } from "@/lib/domain/locale-text";
import { shortDate } from "@/lib/domain/member-dates";
import type { OnboardingFormModel } from "@/lib/types/models";
import { saveOnboardingSectionAction, submitOnboardingAction } from "@/server/actions/doctor-onboarding";

type T = (key: string, vars?: Record<string, string | number>) => string;

function useT(strings: Record<string, unknown>): T {
  return useCallback(
    (key, vars = {}) =>
      (lookupKey(strings, key) || key).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) =>
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m,
      ),
    [strings],
  );
}

function toggle<V>(list: V[], value: V): V[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Pill({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={`${OB_PILL} ${on ? OB_PILL_ON : OB_PILL_OFF}`}>
      {children}
    </button>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className={OB_FIELD}>{label}</span>
      {children}
    </label>
  );
}

type Note = { ok: boolean; text: string } | null;

function SectionFoot({ note, pending, onSave, label }: { note: Note; pending: boolean; onSave: () => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-[#F1DECB] pt-4">
      <button type="button" onClick={onSave} disabled={pending} className={OB_PRIMARY}>
        {label}
      </button>
      {note && (
        <p role={note.ok ? "status" : "alert"} className={`whitespace-pre-line text-[13px] font-semibold ${note.ok ? "text-[#1E4620]" : "text-[#7A4A12]"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

export default function OnboardingForm({
  token,
  initial,
  strings,
  everyQuestions,
}: {
  token: string;
  initial: OnboardingFormModel;
  strings: Record<string, unknown>;
  everyQuestions: string[];
}) {
  const t = useT(strings);
  const [about, setAbout] = useState(initial.about);
  const [photoUrl, setPhotoUrl] = useState(initial.photoUrl);
  const [appointments, setAppointments] = useState(initial.appointments);
  const [fees, setFees] = useState(initial.fees);
  const [before, setBefore] = useState(initial.before);
  const [agreements, setAgreements] = useState(initial.agreements);
  const [agreedAt, setAgreedAt] = useState(initial.agreedAt);
  const [status, setStatus] = useState(initial.status);
  const [done, setDone] = useState<OnboardingSection[]>(initial.done);
  const [current, setCurrent] = useState<OnboardingSection>(currentSection(initial.done));
  const [notes, setNotes] = useState<Partial<Record<OnboardingSection, Note>>>({});
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showOther, setShowOther] = useState(() => about.languages.some((l) => OTHER_LANGUAGES.includes(l)));
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const submitted = status === "submitted";

  const goTo = (s: OnboardingSection) => {
    setCurrent(s);
    document.getElementById(`ob-${s}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const issuesText = (issues: OnboardingIssue[] = []) => issues.map((i) => t(`issue.${i}`)).join("\n") || t("failed");

  const payload = (s: OnboardingSection): unknown =>
    s === "about" ? about : s === "appointments" ? appointments : s === "fees" ? fees : s === "before" ? before : agreements;

  const save = (s: OnboardingSection) => {
    setNotes((n) => ({ ...n, [s]: null }));
    start(async () => {
      const res = await saveOnboardingSectionAction(token, s, payload(s));
      if (res.ok) {
        setDone(res.done);
        setStatus(res.status);
        setAgreedAt(res.agreedAt);
        setNotes((n) => ({ ...n, [s]: { ok: true, text: t("saved") } }));
        const next = ONBOARDING_SECTIONS[ONBOARDING_SECTIONS.indexOf(s) + 1];
        if (next) goTo(next);
      } else {
        const text = res.error === "issues" ? issuesText(res.issues) : res.error === "gone" ? t("goneTitle") : res.error === "rateLimited" ? t("rateLimited") : t("failed");
        setNotes((n) => ({ ...n, [s]: { ok: false, text } }));
      }
    });
  };

  const submit = () => {
    setNotes((n) => ({ ...n, agreements: null }));
    if (!AGREEMENTS.every((a) => agreements[a])) {
      setNotes((n) => ({ ...n, agreements: { ok: false, text: t("agreements.needAll") } }));
      return;
    }
    start(async () => {
      const res = await submitOnboardingAction(token, agreements);
      if (res.ok) {
        setDone(res.done);
        setStatus(res.status);
        setAgreedAt(res.agreedAt);
        setCurrent("agreements");
      } else {
        const text = res.error === "agreements" ? t("agreements.needAll") : res.error === "gone" ? t("goneTitle") : res.error === "rateLimited" ? t("rateLimited") : t("failed");
        setNotes((n) => ({ ...n, agreements: { ok: false, text } }));
      }
    });
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoNote(null);
    // A quick check here; the server checks the file's own bytes again.
    if (file.size > PHOTO_MAX_BYTES) return setPhotoNote(t("about.photoError.tooBig"));
    if (file.type && !["image/jpeg", "image/png"].includes(file.type)) return setPhotoNote(t("about.photoError.type"));
    setUploading(true);
    try {
      const body = new FormData();
      body.append("photo", file);
      const res = await fetch(`/d/welcome/${token}/photo`, { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (json.ok && json.url) setPhotoUrl(json.url);
      else setPhotoNote(t(`about.photoError.${json.error ?? "failed"}`));
    } catch {
      setPhotoNote(t("about.photoError.failed"));
    } finally {
      setUploading(false);
    }
  };

  const fullName = /^dr\b/i.test(about.name.trim()) ? about.name.trim() : `Dr ${about.name.trim()}`;
  const previewLine = [t("about.gp"), about.town.trim(), about.languages.join(", ")].filter(Boolean).join(" · ");
  const sectionClass = `${OB_BOX} flex scroll-mt-4 flex-col gap-4 px-5 py-5`;

  return (
    <div className="flex flex-col gap-5">
      {/* A. Welcome */}
      <div className="flex flex-col gap-2">
        <h1 className="text-[22px] font-bold leading-tight text-brown">{t("title", { surname: initial.surname })}</h1>
        <p className="text-[14px] text-brown-deep">{t("line")}</p>
        <nav aria-label={t("progress")} className="mt-2 flex flex-wrap gap-2">
          {ONBOARDING_SECTIONS.map((s, i) => {
            const isDone = done.includes(s);
            const isCurrent = s === current && !(submitted && s === "agreements");
            return (
              <button
                key={s}
                type="button"
                onClick={() => goTo(s)}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={isDone ? t("stepDone", { step: t(`step.${s}`) }) : undefined}
                className={`${OB_PILL} ${isCurrent ? OB_PILL_ON : isDone ? "border-[#BFD9BA] bg-[#EEF6EC] text-[#1E4620]" : OB_PILL_OFF}`}
              >
                {isDone ? <span aria-hidden>✓</span> : <span aria-hidden className="text-brown-soft">{i + 1}</span>}
                {t(`step.${s}`)}
              </button>
            );
          })}
        </nav>
      </div>

      {/* B. About you */}
      <section id="ob-about" className={sectionClass} aria-labelledby="ob-about-label">
        <p id="ob-about-label" className={OB_LABEL}>{t("step.about")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t("about.name")}>
            <input value={about.name} maxLength={80} onChange={(e) => setAbout({ ...about, name: e.target.value })} className={OB_INPUT} autoComplete="name" />
          </Field>
          <Field label={t("about.practiceName")}>
            <input value={about.practiceName} maxLength={120} onChange={(e) => setAbout({ ...about, practiceName: e.target.value })} className={OB_INPUT} autoComplete="organization" />
          </Field>
          <Field label={t("about.town")}>
            <input value={about.town} maxLength={80} onChange={(e) => setAbout({ ...about, town: e.target.value })} className={OB_INPUT} />
          </Field>
          <Field label={t("about.hpcsa")}>
            <input value={about.hpcsa} maxLength={20} onChange={(e) => setAbout({ ...about, hpcsa: e.target.value })} className={OB_INPUT} />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className={`${OB_FIELD} mb-1.5`}>{t("about.languages")}</legend>
          <div className="flex flex-wrap gap-2">
            {MAIN_LANGUAGES.map((l) => (
              <Pill key={l} on={about.languages.includes(l)} onClick={() => setAbout({ ...about, languages: toggle(about.languages, l) })}>
                {l}
              </Pill>
            ))}
            <Pill on={showOther || about.languages.some((l) => OTHER_LANGUAGES.includes(l))} onClick={() => setShowOther(!showOther)}>
              {t("about.other")}
            </Pill>
          </div>
          {showOther && (
            <div className="flex flex-col gap-2 pl-1">
              <p className="text-[12px] text-brown-deep">{t("about.otherLine")}</p>
              <div className="flex flex-wrap gap-2">
                {OTHER_LANGUAGES.map((l) => (
                  <Pill key={l} on={about.languages.includes(l)} onClick={() => setAbout({ ...about, languages: toggle(about.languages, l) })}>
                    {l}
                  </Pill>
                ))}
              </div>
            </div>
          )}
        </fieldset>

        <div className="flex flex-col gap-2">
          <span className={OB_FIELD}>{t("about.photo")}</span>
          <div className="flex items-center gap-4">
            <DoctorPhoto url={photoUrl} initials={initial.initials} alt={fullName} />
            <div className="flex flex-col gap-1">
              <input ref={fileInput} type="file" accept="image/jpeg,image/png" onChange={upload} className="hidden" />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className={`${OB_PILL} ${OB_PILL_OFF} self-start disabled:opacity-50`}
              >
                {uploading ? t("about.photoUploading") : photoUrl ? t("about.photoReplace") : t("about.photoUpload")}
              </button>
              <p className="text-[12px] text-brown-soft">{t("about.photoHint")}</p>
              <p className="text-[12px] text-brown-deep">{t("about.photoLine")}</p>
            </div>
          </div>
          {photoNote && (
            <p role="alert" className="text-[13px] font-semibold text-[#7A4A12]">
              {photoNote}
            </p>
          )}
        </div>

        <Field label={t("about.bio")}>
          <textarea
            rows={4}
            maxLength={ONBOARDING_BIO_MAX}
            value={about.bio}
            onChange={(e) => setAbout({ ...about, bio: e.target.value })}
            className={`${OB_INPUT} resize-y`}
            aria-describedby="ob-bio-hint"
          />
          <span id="ob-bio-hint" className="flex justify-between gap-4 text-[12px] text-brown-soft">
            <span>{t("about.bioHint")}</span>
            <span className="whitespace-nowrap tabular-nums">{t("about.bioCount", { count: about.bio.length })}</span>
          </span>
        </Field>

        <div className="flex flex-col gap-2">
          <p className={OB_LABEL}>{t("about.preview")}</p>
          <div className="flex flex-col gap-3 rounded-[14px] bg-white px-4 py-4 shadow-[0_6px_18px_rgba(201,74,43,0.10)]">
            <div className="flex items-center gap-4">
              <DoctorPhoto url={photoUrl} initials={initial.initials} alt={fullName} />
              <div>
                <p className="text-base font-bold text-brown">{fullName}</p>
                <p className="text-[13px] text-brown-deep">{previewLine}</p>
              </div>
            </div>
            {about.bio.trim() && <p className="whitespace-pre-line text-[13px] leading-relaxed text-brown-deep">{about.bio.trim()}</p>}
          </div>
        </div>

        <SectionFoot note={notes.about ?? null} pending={pending} onSave={() => save("about")} label={t("save")} />
      </section>

      {/* C. Appointments */}
      <section id="ob-appointments" className={sectionClass} aria-labelledby="ob-appointments-label">
        <p id="ob-appointments-label" className={OB_LABEL}>{t("step.appointments")}</p>
        <fieldset className="flex flex-col gap-2">
          <legend className={`${OB_FIELD} mb-1.5`}>{t("appointments.howBook")}</legend>
          <div className="grid gap-3 md:grid-cols-2" role="radiogroup">
            {(["mandi", "own"] as const).map((mode) => {
              const on = appointments.bookingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setAppointments({ ...appointments, bookingMode: mode })}
                  className={`flex flex-col gap-1 rounded-[14px] border-[1.5px] px-4 py-4 text-left transition-colors ${
                    on ? "border-[#F47B4C] bg-mandi-option" : "border-[#F1DECB] bg-white hover:border-[#F7A267]"
                  }`}
                >
                  <span className="text-[15px] font-bold text-brown">
                    <span aria-hidden className={`mr-2 inline-block h-3 w-3 rounded-full border-2 ${on ? "border-[#F47B4C] bg-[#F47B4C]" : "border-[#E2C9B2]"}`} />
                    {t(mode === "mandi" ? "appointments.mandiTitle" : "appointments.ownTitle")}
                  </span>
                  {mode === "mandi" && <span className="text-[13px] text-brown-deep">{t("appointments.mandiLine")}</span>}
                </button>
              );
            })}
          </div>
          {appointments.bookingMode === "own" && (
            <div className={`${OB_BOX} mt-1 flex flex-col gap-3 bg-white px-4 py-4`}>
              <Field label={t("appointments.ownFirst")}>
                <input
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  value={appointments.bookingUrl}
                  onChange={(e) => setAppointments({ ...appointments, bookingUrl: e.target.value })}
                  className={OB_INPUT}
                />
              </Field>
              <Field label={t("appointments.ownQuick")}>
                <input
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  value={appointments.bookingUrlQuick}
                  onChange={(e) => setAppointments({ ...appointments, bookingUrlQuick: e.target.value })}
                  className={OB_INPUT}
                />
              </Field>
              <p className="text-[13px] text-brown-deep">{t("appointments.ownNote")}</p>
            </div>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={`${OB_FIELD} mb-1.5`}>{t("appointments.video")}</legend>
          <div className="flex flex-wrap gap-2">
            {VIDEO_PLATFORMS.map((v) => (
              <Pill key={v} on={appointments.video === v} onClick={() => setAppointments({ ...appointments, video: appointments.video === v ? null : v })}>
                {t(`appointments.videoChoice.${v}`)}
              </Pill>
            ))}
          </div>
          {appointments.video === "other" && (
            <Field label={t("appointments.videoOtherName")} className="max-w-[320px]">
              <input value={appointments.videoOther} maxLength={60} onChange={(e) => setAppointments({ ...appointments, videoOther: e.target.value })} className={OB_INPUT} />
            </Field>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={`${OB_FIELD} mb-1.5`}>{t("appointments.hours")}</legend>
          <div className="flex flex-wrap gap-2">
            {HOURS.map((h) => (
              <Pill key={h} on={appointments.hours.includes(h)} onClick={() => setAppointments({ ...appointments, hours: toggle(appointments.hours, h) })}>
                {t(`appointments.hour.${h}`)}
              </Pill>
            ))}
          </div>
        </fieldset>

        <SectionFoot note={notes.appointments ?? null} pending={pending} onSave={() => save("appointments")} label={t("save")} />
      </section>

      {/* D. Fees */}
      <section id="ob-fees" className={sectionClass} aria-labelledby="ob-fees-label">
        <p id="ob-fees-label" className={OB_LABEL}>{t("step.fees")}</p>
        <div className="grid gap-3 md:grid-cols-3">
          {(
            [
              ["feeFirst", "fees.first"],
              ["feeFollowUp", "fees.followUp"],
              ["feeQuick", "fees.quick"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={t(label)}>
              <span className="relative">
                <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-brown-soft">
                  R
                </span>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  value={fees[key]}
                  onChange={(e) => setFees({ ...fees, [key]: e.target.value.replace(/[^\d]/g, "") })}
                  className={`${OB_INPUT} pl-7`}
                />
              </span>
            </Field>
          ))}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className={`${OB_FIELD} mb-1.5`}>{t("fees.claims")}</legend>
          <div className="flex gap-2">
            <Pill on={fees.claimsHelp === true} onClick={() => setFees({ ...fees, claimsHelp: fees.claimsHelp === true ? null : true })}>
              {t("fees.yes")}
            </Pill>
            <Pill on={fees.claimsHelp === false} onClick={() => setFees({ ...fees, claimsHelp: fees.claimsHelp === false ? null : false })}>
              {t("fees.no")}
            </Pill>
          </div>
        </fieldset>
        <p className="text-[13px] text-brown-deep">{t("fees.noShare")}</p>
        <SectionFoot note={notes.fees ?? null} pending={pending} onSave={() => save("fees")} label={t("save")} />
      </section>

      {/* E. Before the consultation */}
      <section id="ob-before" className={sectionClass} aria-labelledby="ob-before-label">
        <p id="ob-before-label" className={OB_LABEL}>{t("step.before")}</p>
        <div className="rounded-[14px] border border-[#F1DECB] bg-white px-4 py-4">
          <p className="text-[14px] font-bold text-brown">{t("before.everyTitle")}</p>
          <ol className="mt-2 grid list-decimal gap-x-8 gap-y-1 pl-5 text-[13px] text-brown-deep md:grid-cols-2">
            {everyQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </div>
        <div className="rounded-[14px] border border-[#F1DECB] bg-white px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-bold text-brown">{t("before.extraTitle")}</p>
            <span className="rounded-full bg-[#FFF0D2] px-2.5 py-1 text-[11px] font-bold text-[#7A4A12]">{t("before.draftTag")}</span>
          </div>
          <ul className="mt-3 flex flex-col gap-2.5">
            {EXTRA_QUESTIONS.map((q) => {
              const on = before.extras.includes(q.id);
              return (
                <li key={q.id}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setBefore({ ...before, extras: toggle(before.extras, q.id) })}
                      className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 accent-[#F47B4C]"
                    />
                    <span>
                      <span className="block text-[13px] font-semibold text-brown">{t(`extra.${q.id}.title`)}</span>
                      <span className="block text-[12px] text-brown-soft">{t(`extra.${q.id}.why`)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <Field label={t("before.noteLabel")}>
          <textarea rows={3} maxLength={1000} value={before.note} onChange={(e) => setBefore({ ...before, note: e.target.value })} className={`${OB_INPUT} resize-y`} />
          <span className="text-[12px] text-brown-soft">{t("before.noteLine")}</span>
        </Field>
        <SectionFoot note={notes.before ?? null} pending={pending} onSave={() => save("before")} label={t("save")} />
      </section>

      {/* F. Agreements */}
      <section id="ob-agreements" className={sectionClass} aria-labelledby="ob-agreements-label">
        <p id="ob-agreements-label" className={OB_LABEL}>{t("step.agreements")}</p>
        <ul className="flex flex-col gap-3">
          {AGREEMENTS.map((a: Agreement) => (
            <li key={a}>
              <label className={`flex items-start gap-3 ${submitted ? "" : "cursor-pointer"}`}>
                <input
                  type="checkbox"
                  checked={agreements[a]}
                  disabled={submitted}
                  onChange={() => setAgreements({ ...agreements, [a]: !agreements[a] })}
                  className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 accent-[#F47B4C]"
                />
                <span className="text-[13px] text-brown">
                  {t(`agreements.${a}`)}
                  {agreedAt[a] && agreements[a] && (
                    <span className="mt-0.5 block text-[12px] text-brown-soft">{t("agreements.tickedAt", { date: shortDate(agreedAt[a]!, "en") })}</span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {submitted ? (
          <div role="status" className="rounded-[14px] bg-mandi-card px-4 py-4">
            <p className="text-[15px] font-bold text-brown">{t("agreements.thanks")}</p>
            <p className="mt-1 text-[13px] text-brown-deep">{t("agreements.editLine")}</p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#F1DECB] pt-4">
            <button type="button" onClick={submit} disabled={pending} className={OB_PRIMARY}>
              {t("agreements.submit")}
            </button>
            {notes.agreements && (
              <p role="alert" className="text-[13px] font-semibold text-[#7A4A12]">
                {notes.agreements.text}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
