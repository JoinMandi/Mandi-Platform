/**
 * Stage 7c, doctor onboarding: built in the style of the doctor pages (board
 * 11) from the 7c layout spec. Desktop pages that work on a tablet, no member
 * shell: a white window, the Mandi gradient header with the logo left and
 * "for doctors" right, max width 760 px, centred. Presentation only.
 */
import { Logo } from "@/components/v4/kit";

/** Section labels: 11 px bold, letter-spacing 1.5 px, #B8431F. */
export const OB_LABEL = "text-[11px] font-bold uppercase tracking-[1.5px] text-terra";
/** Boxes: border 1 px #F1DECB, radius 14, background #FFFCF7. */
export const OB_BOX = "rounded-[14px] border border-[#F1DECB] bg-[#FFFCF7]";
/** Pills: 12 px semibold, radius 999, border 1.5 px #F1DECB; selected uses the orange gradient. */
export const OB_PILL = "inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1.5 text-[12px] font-semibold transition-colors";
export const OB_PILL_OFF = "border-[#F1DECB] bg-white text-brown hover:border-[#F7A267]";
export const OB_PILL_ON = "border-[#F47B4C] bg-mandi-bar text-brown";
/** Inputs: border 1.5 px #F1DECB, radius 10, 13 px. */
export const OB_INPUT =
  "w-full rounded-[10px] border-[1.5px] border-[#F1DECB] bg-white px-3 py-2 text-[13px] text-brown placeholder:text-brown-muted focus:border-[#F7A267] focus:outline-none disabled:bg-cream";
/** Field labels inside a section. */
export const OB_FIELD = "text-[13px] font-bold text-brown";
/** Primary button: orange gradient pill. */
export const OB_PRIMARY =
  "inline-flex items-center justify-center rounded-full bg-mandi-button px-5 py-2.5 text-[13px] font-bold text-brown shadow-[0_4px_12px_rgba(244,123,76,0.25)] disabled:opacity-50";

export function OnboardingShell({ forDoctors, children }: { forDoctors: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-brown">
      <header className="bg-mandi-hero">
        <div className="mx-auto flex max-w-[760px] items-center justify-between px-6 py-4">
          <Logo className="h-auto w-[84px]" />
          <span className="text-[12px] font-bold text-brown">{forDoctors}</span>
        </div>
      </header>
      <main className="mx-auto flex max-w-[760px] flex-col gap-5 px-6 py-[22px]">{children}</main>
    </div>
  );
}

/** A link that doesn't open: wrong, cancelled, expired, or she is already live. */
export function OnboardingGone({ forDoctors, title, line }: { forDoctors: string; title: string; line: string }) {
  return (
    <OnboardingShell forDoctors={forDoctors}>
      <section className={`${OB_BOX} px-6 py-5`}>
        <h1 className="text-[22px] font-bold text-brown">{title}</h1>
        {line && <p className="mt-2 text-[14px] text-brown-deep">{line}</p>}
      </section>
    </OnboardingShell>
  );
}
