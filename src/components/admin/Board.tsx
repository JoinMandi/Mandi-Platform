/**
 * The shared pieces of Evelien's v4 board "12 · What the Mandi team sees"
 * (Stage 6b layout spec). Admin screens only, English, for a computer.
 * Presentation only: every value arrives already shaped and through the
 * fewer-than-5 rule.
 */
import Image from "next/image";
import { FEWER_THAN_5 } from "@/lib/domain/funnel";
import type { ReactNode } from "react";

/** White card, gradient header (logo, title, summary on the right), padded body. */
export function Window({
  title,
  summary,
  titleExtra,
  children,
}: {
  title: ReactNode;
  summary?: ReactNode;
  /** Sits right after the title (the funnel's week picker). */
  titleExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[18px] border border-[#F6E0CC] bg-white shadow-[0_14px_34px_rgba(201,74,43,.14)]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-[linear-gradient(135deg,#FFD66B,#FFAA4F_48%,#F47B4C)] px-[22px] py-[14px]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={58} height={58} className="h-auto w-[58px]" />
          <h1 className="text-[15px] font-bold text-[#2C1810]">{title}</h1>
          {titleExtra}
        </div>
        {summary && <p className="text-[12px] font-bold text-[#2C1810]">{summary}</p>}
      </header>
      <div className="flex flex-col gap-[14px] px-[22px] py-[20px]">{children}</div>
    </section>
  );
}

export function SectionLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[11px] font-bold uppercase tracking-[1.5px] text-[#B8431F] ${className}`}>{children}</p>;
}

export function SmallText({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[12px] leading-[1.5] text-[#5A4236] ${className}`}>{children}</p>;
}

export function BodyText({ children }: { children: ReactNode }) {
  return <p className="text-[14px] text-[#4A352B]">{children}</p>;
}

/** On a phone each table scrolls inside its own box; at 1280 px nothing scrolls sideways. */
export function TableBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative -mx-1 overflow-x-auto px-1">
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap border-b-2 border-[#F6E0CC] p-[8px] text-[11px] font-bold uppercase tracking-[1px] text-[#5A4236] ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`border-b border-[#F6E9DC] px-[8px] py-[9px] text-[#2C1810] ${className}`}>{children}</td>;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

export function MainButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`whitespace-nowrap rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)] px-[14px] py-[7px] text-[12px] font-bold text-[#2C1810] disabled:opacity-50 ${className}`}
    />
  );
}

export function SecondButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`whitespace-nowrap rounded-full border-[1.5px] border-[#F7A267] bg-white px-[12px] py-[6px] text-[12px] font-bold text-[#A63A1F] disabled:opacity-50 ${className}`}
    />
  );
}

export function Tag({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11px] font-bold ${
        open ? "bg-[#FFF0D2] text-[#7A4A12]" : "bg-[#DCEBD9] text-[#1E4620]"
      }`}
    >
      {children}
    </span>
  );
}

export function KpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-[linear-gradient(135deg,#FFF1CF,#FFE3D1)] p-[14px]">
      <SectionLabel>{label}</SectionLabel>
      {/* A hidden figure is words, not a number: smaller, so the tile keeps its height. */}
      <p className={`mt-1 font-bold leading-tight text-[#2C1810] ${value === FEWER_THAN_5 ? "pt-1 text-[16px]" : "text-[24px]"}`}>
        {value}
      </p>
    </div>
  );
}

/** Label 150 px, a 12 px track, value 60 px right-aligned. `share` is 0 to 1. */
export function BarRow({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[150px] shrink-0 text-[12px] font-semibold text-[#2C1810]">{label}</span>
      <span className="h-[12px] min-w-0 flex-1 overflow-hidden rounded-full bg-[#FBE3CC]">
        <span
          className="block h-full rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)]"
          style={{ width: `${Math.round(share * 1000) / 10}%` }}
        />
      </span>
      <span className="w-[60px] shrink-0 text-right text-[12px] leading-tight text-[#5A4236]">{value}</span>
    </div>
  );
}
