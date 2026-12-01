/**
 * The shared pieces of Evelien's v4 board 12, "What the Mandi team sees":
 * window, section label, text, tables, buttons, tags, KPI tile and bar row.
 * Admin screens only, English only, for a computer. Values are the board's.
 * Presentation only: no data, no hooks, so server and client screens share it.
 */
import Image from "next/image";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/** Text and line colours from the board. */
export const INK = "#2C1810";
export const RUST = "#B8431F";

export function Window({
  title,
  titleExtra,
  summary,
  children,
  labelledBy,
}: {
  title: ReactNode;
  /** Next to the title (the week picker). */
  titleExtra?: ReactNode;
  /** Right of the header, 12 px bold. */
  summary?: ReactNode;
  children: ReactNode;
  labelledBy?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className="overflow-hidden rounded-[18px] border border-[#F6E0CC] bg-white shadow-[0_14px_34px_rgba(201,74,43,.14)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-[linear-gradient(135deg,#FFD66B,#FFAA4F_48%,#F47B4C)] px-[22px] py-[14px]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={58} height={26} className="h-auto w-[58px] shrink-0" />
          <h2 id={labelledBy} className="font-sans text-[15px] font-bold text-[#2C1810]">
            {title}
          </h2>
          {titleExtra}
        </div>
        {summary != null && <p className="text-[12px] font-bold text-[#2C1810]">{summary}</p>}
      </header>
      <div className="flex flex-col gap-[14px] px-[22px] py-[20px]">{children}</div>
    </section>
  );
}

export function SectionLabel({ children, as: Tag = "p", id }: { children: ReactNode; as?: "p" | "h3"; id?: string }) {
  return (
    <Tag id={id} className="font-sans text-[11px] font-bold uppercase tracking-[1.5px] text-[#B8431F]">
      {children}
    </Tag>
  );
}

export function Small({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[12px] leading-[1.5] text-[#5A4236] ${className}`}>{children}</p>;
}

export function Body({ children }: { children: ReactNode }) {
  return <p className="text-[14px] text-[#4A352B]">{children}</p>;
}

/** On a phone each table scrolls inside its own box; at 1280 px nothing scrolls sideways. */
export function BoardTable({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="relative -mx-1 overflow-x-auto px-1" role="region" aria-label={label} tabIndex={label ? 0 : undefined}>
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}

export function Th({ children, className = "", align }: { children?: ReactNode; className?: string; align?: "right" }) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap border-b-2 border-[#F6E0CC] p-[8px] text-[11px] font-bold uppercase tracking-[1px] text-[#5A4236] ${align === "right" ? "text-right" : ""} ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = "", align }: { children?: ReactNode; className?: string; align?: "right" }) {
  return (
    <td className={`border-b border-[#F6E9DC] px-[8px] py-[9px] text-[#2C1810] ${align === "right" ? "text-right" : ""} ${className}`}>
      {children}
    </td>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function MainButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`whitespace-nowrap rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)] px-[14px] py-[7px] text-[12px] font-bold text-[#2C1810] hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B8431F] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    />
  );
}

export function SecondButton({ className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`whitespace-nowrap rounded-full border-[1.5px] border-[#F7A267] bg-white px-[12px] py-[6px] text-[12px] font-bold text-[#A63A1F] hover:bg-[#FFF6EE] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B8431F] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    />
  );
}

/** The same look as SecondButton, for a link (the week picker). */
export const secondLinkClass =
  "inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] border-[#F7A267] bg-white px-[12px] py-[6px] text-[12px] font-bold text-[#A63A1F] hover:bg-[#FFF6EE] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B8431F]";

export function Tag({ closed, children }: { closed: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11px] font-bold ${
        closed ? "bg-[#DCEBD9] text-[#1E4620]" : "bg-[#FFF0D2] text-[#7A4A12]"
      }`}
    >
      {children}
    </span>
  );
}

export function KpiTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-[16px] bg-[linear-gradient(135deg,#FFF1CF,#FFE3D1)] p-[14px]">
      <SectionLabel>{label}</SectionLabel>
      <p className="mt-1 text-[24px] font-bold leading-tight text-[#2C1810]">{value}</p>
    </div>
  );
}

/** Label 150 px, a 12 px track and a value 60 px wide, right-aligned. */
export function BarRow({ label, fill, value }: { label: string; fill: number; value: string }) {
  const pct = Math.max(0, Math.min(1, fill)) * 100;
  return (
    <div className="flex items-center gap-[10px]">
      <span className="w-[150px] shrink-0 text-[12px] font-semibold text-[#2C1810]">{label}</span>
      <span className="h-[12px] min-w-0 flex-1 overflow-hidden rounded-full bg-[#FBE3CC]" aria-hidden="true">
        <span className="block h-full rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)]" style={{ width: `${pct}%` }} />
      </span>
      <span className="min-w-[60px] shrink-0 whitespace-nowrap text-right text-[12px] text-[#5A4236]">{value}</span>
    </div>
  );
}
