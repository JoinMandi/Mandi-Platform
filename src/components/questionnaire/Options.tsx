/**
 * Answer rows from Evelien's Stage 1d boards (TP13). Presentation only: the
 * caller owns the answer and what a tap does.
 *
 * Row: white, 2 px #F6D9BF border, radius 18 px; 17 px weight 600 with
 * padding 16 px 20 px on a computer, 16 px with 15 px 16 px on a phone.
 * Selected: #F47B4C border on the cream-to-peach option gradient.
 */

const ROW =
  "flex w-full items-center justify-between gap-3 rounded-[18px] border-2 px-4 py-[15px] text-left text-base font-semibold leading-snug text-brown transition-colors lg:px-5 lg:py-4 lg:text-[17px]";

function rowClass(selected: boolean) {
  return `${ROW} ${selected ? "border-coral bg-mandi-option" : "border-cream-deep bg-white hover:border-coral"}`;
}

/** Single choice: a 24 px round gradient dot on the right when chosen. */
export function OptionRow({
  selected,
  onClick,
  children,
  lang,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  lang?: string;
}) {
  return (
    <button type="button" lang={lang} aria-pressed={selected} onClick={onClick} className={rowClass(selected)}>
      <span>{children}</span>
      <span
        aria-hidden
        className={`h-6 w-6 flex-shrink-0 rounded-full ${selected ? "bg-mandi-button" : ""}`}
      />
    </button>
  );
}

/** Several choices: a 24 px square tick box on the right (2 px #F7A267, radius 8 px). */
export function TickRow({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className={rowClass(selected)}>
      <span>{children}</span>
      <span
        aria-hidden
        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg ${
          selected ? "bg-mandi-button" : "border-2 border-[#F7A267] bg-white"
        }`}
      >
        {selected && (
          <svg width="13" height="13" viewBox="0 0 12 12" className="text-brown">
            <path d="M2 6.5l2.5 2.5L10 3" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
        )}
      </span>
    </button>
  );
}
