/**
 * Stage 4 building blocks from Evelien's v4 boards: the Stage 1c buttons,
 * the cream and white cards, and the "split" (the /language layout).
 * Presentation only.
 */
import Image from "next/image";
import Link from "next/link";

/** Gradient pill, dark bold text. */
export const MAIN_BUTTON =
  "inline-flex items-center justify-center rounded-full bg-mandi-button px-8 py-4 text-center text-base font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.35)] disabled:cursor-not-allowed disabled:opacity-50 lg:py-3.5";
/** White, 2 px #F7A267, bold #A63A1F. Same height as MAIN_BUTTON. */
export const OUTLINE_BUTTON =
  "inline-flex items-center justify-center rounded-full border-2 border-[#F7A267] bg-white px-8 py-3.5 text-center text-base font-bold text-terra-dark disabled:opacity-50 lg:py-3";
/** Cream gradient card. */
export const CREAM_CARD = "rounded-[20px] bg-mandi-card";
/** White card with a soft shadow. */
export const WHITE_CARD = "rounded-[20px] bg-white shadow-[0_6px_22px_rgba(103,60,51,0.10)]";

export function Logo({ className = "h-8 w-auto lg:h-auto lg:w-[110px]" }: { className?: string }) {
  return <Image src="/brand/mandi-v4-logo.png" alt="Mandi" width={586} height={261} priority className={className} />;
}

export function BackLink({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={`text-sm font-bold text-brown underline-offset-2 hover:underline ${className}`}>
      <span aria-hidden>← </span>
      {children}
    </Link>
  );
}

/**
 * The split. Computer (lg): a 440 px gradient panel on the left (40 px 44 px,
 * logo 110 px, 40 px gap, heading 38 px bold, line 17 px 600) and the content
 * vertically centred on the right (44 px 64 px, 16 px gaps). Phone: one
 * column on cream, logo and heading first.
 */
export function Split({
  title,
  line,
  left,
  rightClassName = "lg:px-16 lg:py-11 lg:gap-4",
  leftClassName = "lg:px-11 lg:py-10",
  phoneBand = false,
  titleClassName = "",
  eyebrow,
  phoneTop,
  phoneTitleSize,
  children,
}: {
  title: React.ReactNode;
  line?: React.ReactNode;
  /** Anything else on the left panel, under the line. */
  left?: React.ReactNode;
  rightClassName?: string;
  leftClassName?: string;
  /**
   * Phone: logo, heading and line on a full-width gradient band (135deg
   * #FFD66B, #FFAA4F 48%, #F47B4C; logo 72 px, heading 30 px, line 15 px 600).
   */
  phoneBand?: boolean;
  titleClassName?: string;
  /**
   * A small line above the heading, such as the joining step counter: on a
   * computer under the logo (14 px, 600), on a phone beside the logo.
   */
  eyebrow?: React.ReactNode;
  /** Phone only, above the logo (for example a Back link). */
  phoneTop?: React.ReactNode;
  /** Phone heading size, when the board differs from the default. */
  phoneTitleSize?: string;
  children: React.ReactNode;
}) {
  const phoneSize = phoneTitleSize ?? (phoneBand ? "text-[30px]" : "text-[28px] sm:text-4xl");
  return (
    <main className="min-h-[100dvh] bg-cream">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-5 py-5 sm:px-8 sm:py-8 lg:mx-0 lg:max-w-none lg:flex-row lg:p-0">
        <div
          className={`lg:w-[440px] lg:flex-shrink-0 lg:bg-mandi-split ${
            phoneBand ? "-mx-5 -mt-5 bg-mandi-hero px-5 pb-7 pt-6 sm:-mx-8 sm:-mt-8 sm:px-8 lg:m-0" : ""
          } ${leftClassName}`}
        >
          {phoneTop && <div className="mb-4 lg:hidden">{phoneTop}</div>}
          <div className="flex items-center justify-between gap-4 lg:block">
            <Logo className={phoneBand ? "h-auto w-[72px] lg:w-[110px]" : undefined} />
            {eyebrow && <p className="text-sm font-semibold text-brown lg:mt-10">{eyebrow}</p>}
          </div>
          <h1
            className={`font-display font-bold leading-tight text-brown lg:text-[38px] ${
              eyebrow ? "lg:mt-2" : "lg:mt-10"
            } ${phoneBand ? "mt-5" : "mt-8"} ${phoneSize} ${titleClassName}`}
          >
            {title}
          </h1>
          {line && (
            <p
              className={`mt-2 lg:text-[17px] lg:font-semibold lg:text-brown ${
                phoneBand ? "text-[15px] font-semibold text-brown" : "text-sm text-brown-soft"
              }`}
            >
              {line}
            </p>
          )}
          {left}
        </div>
        <div className={`mt-6 flex flex-1 flex-col gap-3 lg:mt-0 lg:justify-center ${rightClassName}`}>{children}</div>
      </div>
    </main>
  );
}

/** Buttons at the bottom on a phone (full width), side by side on a computer. */
export function Actions({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-auto flex flex-col gap-3 pt-6 lg:mt-2 lg:flex-row lg:items-center lg:gap-4 lg:pt-0 [&>*]:w-full lg:[&>*]:w-auto">
      {children}
    </div>
  );
}

/** "Lead rest": the lead in bold. */
export function Lead({ lead, rest }: { lead: string; rest: string }) {
  return (
    <>
      <strong className="font-bold text-brown">{lead}</strong> {rest}
    </>
  );
}

export function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="flex-shrink-0 text-terra">
      <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Small gradient tick box. */
export function TickBox() {
  return (
    <span aria-hidden className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md bg-mandi-button">
      <svg width="11" height="11" viewBox="0 0 12 12" className="text-brown">
        <path d="M2 6.5l2.5 2.5L10 3" stroke="currentColor" strokeWidth="2" fill="none" />
      </svg>
    </span>
  );
}
