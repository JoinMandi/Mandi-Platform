"use client";

/** "Save as PDF": the browser's print dialog (no file is made on our side). */
export default function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-full border-2 border-brown px-4 py-2 text-[13px] font-bold text-brown hover:bg-[#FFF5DA] print:hidden"
    >
      {label}
    </button>
  );
}
