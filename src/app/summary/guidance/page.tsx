"use client";

import Link from "next/link";

/**
 * Guidance for the conversation with her doctor, on its own page with its
 * own print. Her doctor summary and answers are at /summary.
 */
export default function SummaryGuidancePage() {
  return (
    <main className="bg-white text-brown">
      <div className="mx-auto max-w-3xl px-8 py-10 print:px-0 print:py-0">
        <div className="mb-6 flex items-center justify-between print:hidden">
          <Link href="/roadmap" className="link-warm text-sm text-terra">
            ← Back to my results
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full bg-terra px-5 py-2.5 text-sm font-semibold text-cream"
          >
            Print
          </button>
        </div>

        <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
          Mandi · staging.joinmandi.co.za · joinmandi.com
        </p>

        <section id="guidance" className="mt-8">
          <p className="text-[11px] uppercase tracking-[0.22em] text-terra font-semibold">
            Guidance
          </p>
          <h2 className="mt-1 font-display text-3xl text-brown">
            My conversation with my doctor
          </h2>
          <p className="mt-2 text-sm text-brown/70">
            You and your doctor want the same thing: for you to feel like yourself
            again. These notes help you make the most of your time together.
          </p>

          <h3 className="mt-6 font-display text-lg text-brown">Before you go</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-brown/80">
            <li>This PDF, printed or on your phone</li>
            <li>Your medicines and supplements, or photos of the boxes</li>
            <li>The date of your last period, roughly is fine</li>
            <li>The age your mother reached menopause, if you can ask her</li>
          </ul>

          <h3 className="mt-6 font-display text-lg text-brown">
            Three things to say out loud
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-brown/80">
            <li>What I think is going on</li>
            <li>How I would like us to treat it, together</li>
            <li>What matters most to me right now</li>
          </ul>

          <h3 className="mt-6 font-display text-lg text-brown">
            Questions you can ask
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-brown/80">
            <li>Could this be hormonal, even if a blood test was normal?</li>
            <li>What are my options, with and without HRT?</li>
            <li>What are the benefits and risks for someone like me?</li>
            <li>When should we check how it is going?</li>
            <li>Can you help me claim from my medical aid? Is there a form?</li>
          </ul>

          <div className="mt-6 rounded-2xl border-l-4 border-terra bg-cream-soft p-4 text-sm">
            <p className="font-semibold">If it does not feel right</p>
            <p className="mt-1 text-brown/75">
              Feeling rushed? “This matters to me. Can we look at the whole
              picture?” Told it is just your age? “It is affecting my life. What
              can we do?” You can always ask for a second opinion.
            </p>
          </div>
        </section>

        <p className="mt-10 text-xs text-brown/50">
          Mandi is not a diagnosis or a substitute for medical care. If you are in
          danger, call 112. SADAG: 0800 567 567.
        </p>
      </div>
    </main>
  );
}
