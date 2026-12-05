"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import SlideOver from "@/components/admin/SlideOver";
import { FormGrid, Field, TagPicker, inputClass } from "@/components/admin/FormPrimitives";
import Button from "@/components/ui/Button";
import DoctorApplications from "@/components/admin/DoctorApplications";
import OnboardingAnswers from "@/components/admin/OnboardingAnswers";
import {
  fetchDoctors,
  saveDoctor,
  removeDoctor,
  uploadDoctorPhotoAction,
  fetchDoctorApplications,
  fetchDoctorEmails,
  fetchDoctorOnboarding,
  fetchOnboardingAnswers,
  sendOnboardingLinkAction,
} from "@/server/actions/doctors";
import type { DoctorFormIssue } from "@/lib/domain/doctor-profile";
import { liveAllowed, onboardingPill, type OnboardingPill } from "@/lib/domain/doctor-onboarding";
import type { DoctorOnboardingRow, DoctorRow as Doctor } from "@/lib/types/database";
import type { DoctorOnboardingAnswers } from "@/lib/types/models";

type DoctorDraft = Omit<Doctor, "id" | "created_at" | "updated_at">;

const LANG_OPTS = ["English","Afrikaans","isiZulu","isiXhosa","Sesotho","Setswana"];

const EMPTY: DoctorDraft = {
  name: "",
  practice: "",
  photo_url: null,
  bio: "",
  languages: [],
  booking_url: "",
  published: false,
  town: "",
  intro: "",
  fee_from: null,
  fee_to: null,
  booking_url_quick: "",
  uses_teams: false,
};

const ISSUES: Record<DoctorFormIssue, string> = {
  bookingUrl: "The first-appointment booking link must start with https://",
  bookingUrlQuick: "The 15-minute booking link must start with https://",
  email: "The appointment email isn't one plain address.",
  bio: "The bio is longer than 1,200 characters.",
  live: "She can't go Live yet: she hasn't submitted her onboarding.",
};

/** Stage 7c, G: the onboarding status pill. */
const PILL: Record<OnboardingPill, { label: string; className: string }> = {
  not_sent: { label: "Not sent", className: "bg-brown/10 text-brown/60" },
  sent: { label: "Sent", className: "bg-golden/30 text-brown" },
  started: { label: "Started", className: "bg-[#FFE2C2] text-[#7A4A12]" },
  submitted: { label: "Submitted", className: "bg-[#DCEBD9] text-[#1E4620]" },
  live: { label: "Live", className: "bg-coral/25 text-terra" },
};

const SEND_ERROR: Record<string, string> = {
  noDoctor: "That doctor profile is gone. Refresh the page.",
  live: "She's live already. Set her to Draft first if her details need to change.",
  noEmail: "Add her email for appointment emails (Edit) first: the link goes there.",
  failed: "The link didn't send. Please try again.",
};

/** "650" → 650; anything else → null. */
function rand(value: string): number | null {
  const n = Number(value.trim());
  return value.trim() !== "" && Number.isInteger(n) && n > 0 && n <= 99999 ? n : null;
}

export default function AdminDoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[] | null>(null);
  const [onboarding, setOnboarding] = useState<Record<string, DoctorOnboardingRow>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [answers, setAnswers] = useState<DoctorOnboardingAnswers | null>(null);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const [issues, setIssues] = useState<DoctorFormIssue[]>([]);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [draft, setDraft] = useState<DoctorDraft>(EMPTY);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    const [list, addresses, rows] = await Promise.all([fetchDoctors(), fetchDoctorEmails(), fetchDoctorOnboarding()]);
    setDoctors(list);
    setEmails(addresses);
    setOnboarding(rows);
  };

  useEffect(() => {
    void load();
  }, []);

  const openNew = () => { setEditing(null); setDraft(EMPTY); setEmail(""); setIssues([]); setOpen(true); };
  const openEdit = (d: Doctor) => {
    setEditing(d);
    setDraft({
      name: d.name,
      practice: d.practice ?? "",
      photo_url: d.photo_url,
      bio: d.bio ?? "",
      languages: d.languages ?? [],
      booking_url: d.booking_url ?? "",
      published: d.published,
      town: d.town ?? "",
      intro: d.intro ?? "",
      fee_from: d.fee_from,
      fee_to: d.fee_to,
      booking_url_quick: d.booking_url_quick ?? "",
      uses_teams: d.uses_teams,
    });
    setEmail(emails[d.id] ?? "");
    setIssues([]);
    setOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const url = await uploadDoctorPhotoAction(file);
    setUploading(false);
    if (!url) {
      alert("Upload failed. Please try again.");
      return;
    }
    setDraft((d) => ({ ...d, photo_url: url }));
  };

  const save = async () => {
    setSaving(true);
    const result = await saveDoctor(editing?.id ?? null, {
      name: draft.name.trim(),
      practice: draft.practice?.trim() || null,
      photo_url: draft.photo_url,
      bio: draft.bio?.trim() || null,
      languages: draft.languages,
      booking_url: draft.booking_url?.trim() || null,
      published: draft.published,
      town: draft.town?.trim() || null,
      intro: draft.intro?.trim() || null,
      fee_from: draft.fee_from,
      fee_to: draft.fee_from !== null && draft.fee_to !== null && draft.fee_to >= draft.fee_from ? draft.fee_to : null,
      booking_url_quick: draft.booking_url_quick?.trim() || null,
      uses_teams: draft.uses_teams,
    }, email);
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues);
      return;
    }
    setOpen(false);
    await load();
  };

  const sendLink = async (d: Doctor) => {
    setSending(d.id);
    setSent(null);
    const result = await sendOnboardingLinkAction(d.id);
    setSending(null);
    setSent(
      result.ok
        ? {
            id: d.id,
            ok: true,
            text: result.to === "test" ? "Link sent to the test address (EMAIL_TEST_TO). Any older link has stopped working." : "Link sent to her appointment email. Any older link has stopped working.",
          }
        : { id: d.id, ok: false, text: SEND_ERROR[result.error] ?? SEND_ERROR.failed },
    );
    await load();
  };

  const viewAnswers = async (d: Doctor) => {
    setAnswers(await fetchOnboardingAnswers(d.id));
  };

  const editingStatus = editing ? onboarding[editing.id]?.status ?? null : null;
  const liveLocked = !liveAllowed(Boolean(editing?.published), true, editingStatus);

  const remove = async (id: string) => {
    if (!confirm("Remove this doctor profile?")) return;
    await removeDoctor(id);
    await load();
  };

  return (
    <div className="px-6 sm:px-10 py-10 max-w-6xl mx-auto">
      <header className="flex items-start justify-between mb-8 gap-4 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-terra font-semibold mb-2">Featured</p>
          <h1 className="font-display text-4xl text-brown">Doctors</h1>
          <p className="text-brown/65 mt-2">Meet-the-Doctors profiles shown on the Find a Doctor page.</p>
        </div>
        <Button onClick={openNew}>+ Add doctor</Button>
      </header>

      {doctors === null ? (
        <p className="text-sm text-brown/50">Loading…</p>
      ) : doctors.length === 0 ? (
        <p className="text-sm text-brown/50">No doctors yet. Add your first profile.</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {doctors.map((d) => (
            <article key={d.id} className="bg-cream-soft rounded-3xl shadow-warm p-6 flex flex-col items-center text-center">
              <div className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-br from-golden via-pink-mandi to-terra mb-4 relative shadow-warm">
                {d.photo_url && (
                  <Image src={d.photo_url} alt={d.name} fill sizes="96px" className="object-cover" />
                )}
              </div>
              <h3 className="font-display text-xl text-brown">{d.name}</h3>
              <p className="text-terra text-sm font-semibold">{d.practice ?? "–"}</p>
              <div className="flex gap-1.5 flex-wrap justify-center mt-3">
                {(d.languages ?? []).map((l) => (
                  <span key={l} className="text-[11px] bg-golden/25 text-brown px-2.5 py-0.5 rounded-full font-medium">{l}</span>
                ))}
              </div>
              {(() => {
                const status = onboarding[d.id]?.status ?? null;
                const pill = PILL[onboardingPill(d.published, status)];
                return (
                  <>
                    <p className={`mt-4 text-[10px] uppercase tracking-wider font-semibold px-2.5 py-0.5 rounded-full ${pill.className}`}>
                      {pill.label}
                    </p>
                    {!d.published && (
                      <button
                        onClick={() => sendLink(d)}
                        disabled={sending === d.id}
                        className="mt-3 bg-cream border-2 border-terra text-terra text-xs font-semibold px-4 py-1.5 rounded-full hover:bg-terra hover:text-cream transition-colors disabled:opacity-50"
                      >
                        {sending === d.id ? "Sending…" : status && status !== "not_sent" ? "Send again" : "Send onboarding link"}
                      </button>
                    )}
                    {sent?.id === d.id && (
                      <p role={sent.ok ? "status" : "alert"} className={`mt-2 text-xs ${sent.ok ? "text-[#1E4620]" : "text-[#7A4A12] font-semibold"}`}>
                        {sent.text}
                      </p>
                    )}
                    <div className="flex gap-3 mt-4 text-xs">
                      <button onClick={() => openEdit(d)} className="text-terra font-semibold hover:text-brown">Edit</button>
                      {status && status !== "not_sent" && (
                        <button onClick={() => viewAnswers(d)} className="text-terra font-semibold hover:text-brown">View answers</button>
                      )}
                      <button onClick={() => remove(d.id)} className="text-brown/60 hover:text-terra">Delete</button>
                    </div>
                  </>
                );
              })()}
            </article>
          ))}
        </div>
      )}

      <DoctorApplications load={fetchDoctorApplications} />

      <SlideOver open={answers !== null} onClose={() => setAnswers(null)} title={answers ? `Onboarding: ${answers.doctor.name}` : "Onboarding"} width="lg">
        {answers && <OnboardingAnswers answers={answers} />}
      </SlideOver>

      <SlideOver
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit doctor" : "Add doctor"}
        width="lg"
        footer={
          <div className="flex gap-3 justify-end">
            <button onClick={() => setOpen(false)} className="text-sm text-brown/60 font-medium px-4 py-2">Cancel</button>
            <Button onClick={save} disabled={!draft.name.trim() || saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          {/* Photo uploader */}
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full overflow-hidden bg-gradient-to-br from-golden via-pink-mandi to-terra relative flex-shrink-0">
              {draft.photo_url && (
                <Image src={draft.photo_url} alt="" fill sizes="80px" className="object-cover" />
              )}
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-brown/55 font-semibold mb-2">Photo</p>
              <input ref={fileInput} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className="bg-cream border-2 border-terra text-terra text-xs font-semibold px-4 py-2 rounded-full hover:bg-terra hover:text-cream transition-colors disabled:opacity-50"
              >
                {uploading ? "Uploading…" : draft.photo_url ? "Replace photo" : "Upload photo"}
              </button>
              {draft.photo_url && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, photo_url: null })}
                  className="ml-2 text-xs text-brown/60 hover:text-terra"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <FormGrid>
            <Field label="Name" full>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Practice" full>
              <input value={draft.practice ?? ""} onChange={(e) => setDraft({ ...draft, practice: e.target.value })} className={inputClass} placeholder="e.g. Integrative Medicine" />
            </Field>
            {issues.length > 0 && (
              <div role="alert" className="sm:col-span-2 rounded-xl bg-[#FFF0D2] px-4 py-3 text-sm font-semibold text-[#7A4A12]">
                {issues.map((i) => (
                  <p key={i}>{ISSUES[i]}</p>
                ))}
              </div>
            )}
            <Field label="First-appointment booking link (30 min)" full>
              <input type="url" value={draft.booking_url ?? ""} onChange={(e) => setDraft({ ...draft, booking_url: e.target.value })} className={inputClass} placeholder="https://calendly.com/… or the doctor's own system" />
            </Field>
            <Field label="15-minute booking link" full>
              <input type="url" value={draft.booking_url_quick ?? ""} onChange={(e) => setDraft({ ...draft, booking_url_quick: e.target.value })} className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="Email for appointment emails" full>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="Where new appointment emails go. Never shown publicly." />
            </Field>
            <Field label="Microsoft Teams" full>
              <label className="inline-flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={draft.uses_teams} onChange={(e) => setDraft({ ...draft, uses_teams: e.target.checked })} className="w-5 h-5 accent-terra" />
                <span className="text-sm text-brown/80">Uses Teams: her appointment card shows How to join</span>
              </label>
            </Field>
            <Field label="Languages" full>
              <TagPicker options={LANG_OPTS} selected={draft.languages ?? []} onChange={(v) => setDraft({ ...draft, languages: v })} />
            </Field>
            <Field label="Bio (shown on Your doctor)" full>
              <textarea
                rows={5}
                maxLength={1200}
                value={draft.bio ?? ""}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                className={`${inputClass} resize-none`}
                placeholder="In the doctor's own words. Warm and human, not a CV."
              />
            </Field>
            <Field label="Based in (town)" full>
              <input value={draft.town ?? ""} maxLength={80} onChange={(e) => setDraft({ ...draft, town: e.target.value })} className={inputClass} placeholder="e.g. Stellenbosch" />
            </Field>
            <Field label="Intro for Meet your doctor (TP37)" full>
              <textarea
                rows={3}
                maxLength={320}
                value={draft.intro ?? ""}
                onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                className={`${inputClass} resize-none`}
                placeholder="Two sentences in her own words. No links."
              />
            </Field>
            <Field label="First consult fee from (R)">
              <input inputMode="numeric" value={draft.fee_from ?? ""} onChange={(e) => setDraft({ ...draft, fee_from: rand(e.target.value) })} className={inputClass} placeholder="650" />
            </Field>
            <Field label="Fee to (R), optional">
              <input inputMode="numeric" value={draft.fee_to ?? ""} onChange={(e) => setDraft({ ...draft, fee_to: rand(e.target.value) })} className={inputClass} placeholder="850" />
            </Field>
            <Field label="Live" full>
              <label className={`inline-flex items-center gap-3 ${liveLocked && !draft.published ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                <input
                  type="checkbox"
                  checked={draft.published}
                  disabled={liveLocked && !draft.published}
                  onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
                  className="w-5 h-5 accent-terra"
                />
                <span className="text-sm text-brown/80">Live: matched to women and shown on the Find a Doctor page</span>
              </label>
              {liveLocked && !draft.published && (
                <p className="mt-1 text-xs text-brown/60">Live opens once she has submitted her onboarding.</p>
              )}
            </Field>
          </FormGrid>
        </div>
      </SlideOver>
    </div>
  );
}
