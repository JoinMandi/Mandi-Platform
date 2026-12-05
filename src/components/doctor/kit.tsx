/**
 * The doctor's side (board 11): desktop pages that also work on a tablet.
 * No member shell, no navigation: a header gradient with "for doctors".
 * Presentation only; every string arrives ready.
 */
import { Logo } from "@/components/v4/kit";

export const DS_LABEL = "text-[12px] font-bold tracking-[2px] text-terra";
export const DS_BOX = "rounded-[18px] bg-white px-5 py-4 shadow-[0_6px_18px_rgba(201,74,43,0.10)]";

export function DoctorShell({ forDoctors, children }: { forDoctors: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-cream text-brown print:bg-white">
      <header className="bg-mandi-band px-6 py-4 print:bg-none print:px-0">
        <div className="mx-auto flex max-w-[1040px] items-center gap-3">
          <Logo className="h-auto w-[84px]" />
          <span className="rounded-full bg-[#FFF5DA] px-3 py-1 text-xs font-bold text-brown">{forDoctors}</span>
        </div>
      </header>
      <main className="mx-auto flex max-w-[1040px] flex-col gap-5 px-6 py-6 print:px-0">{children}</main>
    </div>
  );
}

export function DoctorGone({ forDoctors, title, line }: { forDoctors: string; title: string; line: string }) {
  return (
    <DoctorShell forDoctors={forDoctors}>
      <section className={`${DS_BOX} max-w-[640px]`}>
        <h1 className="text-2xl font-bold text-brown">{title}</h1>
        <p className="mt-2 text-[15px] text-brown-deep">{line}</p>
      </section>
    </DoctorShell>
  );
}
