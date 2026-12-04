/**
 * Stage 8a building blocks from Evelien's v4 boards "6 · Her Mandi, as a
 * member" (phone and computer): the shell with its phone tab bar and
 * computer menu, cards, buttons, and her blanket. Presentation only: every
 * string arrives already in her language.
 */
import Link from "next/link";
import { Logo } from "@/components/v4/kit";
import Quilt from "@/components/ui/Quilt";
import { buildQuilt } from "@/lib/domain/quilt";
import { visibleFor } from "@/lib/domain/member-blankets";

// ── Shared pieces ─────────────────────────────────────────────────

/** White card: radius 20 (computer 22), padding 14 16 (computer 20 22). */
export const M_WHITE =
  "rounded-[20px] bg-white px-4 py-[14px] shadow-[0_6px_18px_rgba(201,74,43,0.10)] lg:rounded-[22px] lg:px-[22px] lg:py-5";
/** Cream card: 135deg #FFF1CF to #FFE3D1. */
export const M_CREAM = "rounded-[20px] bg-mandi-card px-4 py-[14px]";
/** Main button: phone full width 17 px, padding 15; computer 16 px, 13 30, left-aligned. */
export const M_MAIN =
  "flex w-full items-center justify-center rounded-full bg-mandi-button p-[15px] text-center text-[17px] font-bold text-brown shadow-[0_8px_18px_rgba(244,123,76,0.30)] disabled:cursor-not-allowed disabled:opacity-60 lg:inline-flex lg:w-auto lg:self-start lg:px-[30px] lg:py-[13px] lg:text-base";
/** Outlined button: white, 2 px #F7A267, #A63A1F bold. */
export const M_OUTLINE =
  "flex w-full items-center justify-center rounded-full border-2 border-[#F7A267] bg-white px-6 py-3 text-center text-[15px] font-bold text-terra-dark hover:bg-cream lg:inline-flex lg:w-auto lg:self-start";
/** Small pill button ("Diary", "Lesson 2", "Open my diary", "Carry on"). */
export const M_PILL =
  "inline-flex flex-shrink-0 items-center rounded-full bg-mandi-button px-[14px] py-[9px] text-[13px] font-bold text-brown lg:px-4";
/** Section label (computer). */
export const M_LABEL = "text-[11px] font-bold uppercase tracking-[1.5px] text-terra";
/** Links: #B8431F, hover #8A2F15. */
export const M_LINK = "font-semibold text-terra hover:text-[#8A2F15]";
/** Phone page title. */
export const M_TITLE = "text-[26px] font-bold leading-tight text-brown lg:text-[30px]";

// ── Icons (22 px tabs, 20 px menu) ────────────────────────────────

export type NavKey = "home" | "blanket" | "diary" | "learn" | "help" | "me";

function Icon({ name, size, stroke }: { name: NavKey; size: number; stroke: number }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: stroke, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === "home" && (
        <>
          <path {...p} d="M3.5 10.5 12 4l8.5 6.5" />
          <path {...p} d="M5.5 9.5V20h13V9.5" />
          <path {...p} d="M10 20v-5h4v5" />
        </>
      )}
      {name === "blanket" && (
        <>
          <rect {...p} x="4" y="4" width="16" height="16" rx="2.5" />
          <path {...p} d="M12 4v16M4 12h16" strokeDasharray="2 2" />
        </>
      )}
      {name === "diary" && (
        <>
          <path {...p} d="M6 3.5h10.5A1.5 1.5 0 0 1 18 5v15.5H7.5A1.5 1.5 0 0 1 6 19Z" />
          <path {...p} d="M6 17.5h12M9.5 8h5M9.5 11.5h5" />
        </>
      )}
      {name === "learn" && (
        <>
          <circle {...p} cx="12" cy="12" r="8.5" />
          <path {...p} d="m10 8.8 5 3.2-5 3.2Z" />
        </>
      )}
      {name === "help" && (
        <>
          <circle {...p} cx="12" cy="12" r="8.5" />
          <path {...p} d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.4M12 16.6v.1" />
        </>
      )}
      {name === "me" && (
        <>
          <circle {...p} cx="12" cy="8.5" r="3.8" />
          <path {...p} d="M4.8 20c.9-3.6 3.8-5.6 7.2-5.6s6.3 2 7.2 5.6" />
        </>
      )}
    </svg>
  );
}

// ── The shell: phone tab bar, computer menu ───────────────────────

export interface NavLabels {
  label: string;
  home: string;
  blanket: string;
  diary: string;
  learn: string;
  me: string;
  myBlankets: string;
  menopause101: string;
  help: string;
}

const PHONE_TABS: { key: NavKey; href: string; label: keyof NavLabels }[] = [
  { key: "home", href: "/my-journey", label: "home" },
  { key: "blanket", href: "/my-journey/blanket", label: "blanket" },
  { key: "diary", href: "/my-journey/diary", label: "diary" },
  { key: "learn", href: "/my-journey/learn", label: "learn" },
  { key: "me", href: "/my-journey/me", label: "me" },
];

const MENU_ROWS: { key: NavKey; href: string; label: keyof NavLabels }[] = [
  { key: "home", href: "/my-journey", label: "home" },
  { key: "blanket", href: "/my-journey/history", label: "myBlankets" },
  { key: "diary", href: "/my-journey/diary", label: "diary" },
  { key: "learn", href: "/my-journey/learn", label: "menopause101" },
  { key: "help", href: "/help/hermi", label: "help" },
  { key: "me", href: "/my-journey/me", label: "me" },
];

/**
 * Every member screen. Phone: content over a fixed bottom tab bar (Home,
 * Blanket, Diary, Learn, Me). Computer (1024 px and wider): a 230 px left
 * menu (Home, My blankets, Diary, Menopause 101, Help, Me) beside the main
 * area (30 px 40 px, 16 px gaps).
 */
export function MemberShell({
  current,
  nav,
  lang,
  children,
}: {
  current: NavKey;
  nav: NavLabels;
  lang: string;
  children: React.ReactNode;
}) {
  return (
    <div lang={lang} className="min-h-[100dvh] bg-cream text-brown lg:flex">
      <nav
        aria-label={nav.label}
        className="hidden w-[230px] flex-shrink-0 flex-col gap-1 border-r border-[#F6E3D1] bg-white px-[18px] py-6 lg:flex"
      >
        <Link href="/my-journey" className="mb-5 block px-[14px]">
          <Logo className="h-auto w-[100px]" />
        </Link>
        {MENU_ROWS.map((row) => {
          const on = row.key === current;
          return (
            <Link
              key={row.key}
              href={row.href}
              aria-current={on ? "page" : undefined}
              className={`flex items-center gap-3 rounded-[14px] px-[14px] py-3 text-[15px] font-semibold ${
                on ? "bg-mandi-option text-terra" : "text-brown-soft hover:bg-cream"
              }`}
            >
              <Icon name={row.key} size={20} stroke={on ? 1.9 : 1.6} />
              {nav[row.label]}
            </Link>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col pb-[84px] lg:gap-4 lg:px-10 lg:py-[30px] lg:pb-[30px]">{children}</div>

      <nav
        aria-label={nav.label}
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-cream-deep bg-white px-[6px] pb-[14px] pt-[10px] lg:hidden"
      >
        {PHONE_TABS.map((tab) => {
          const on = tab.key === current;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-[3px] text-[11px] font-semibold ${on ? "text-terra" : "text-brown-soft"}`}
            >
              <Icon name={tab.key} size={22} stroke={on ? 1.9 : 1.6} />
              {nav[tab.label]}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Phone top row: Back on the left, logo on the right (or logo alone). */
export function PhoneTop({ back, backLabel, right }: { back?: string; backLabel?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 pt-5 lg:hidden">
      {back ? (
        <Link href={back} className="text-sm font-bold text-brown underline-offset-2 hover:underline">
          <span aria-hidden>← </span>
          {backLabel}
        </Link>
      ) : (
        <Logo className="h-auto w-[72px]" />
      )}
      {back ? <Logo className="h-auto w-[72px]" /> : right}
    </div>
  );
}

// ── Her blanket ───────────────────────────────────────────────────

/**
 * Her blanket, drawn as in Stages 4 and 5. Golden patches are the ones the
 * domain decided (goldenPatches); a blanket with any gets the golden frame.
 * Sizes are the boards': 9/2 px (86 wide), 22/4 (204), 27/4 (244), 38/5 (339).
 */
export function MemberBlanket({
  answers,
  golden,
  patchPx,
  gapPx,
  frame = "phone",
  label,
}: {
  answers: Record<number, unknown>;
  golden: readonly number[];
  patchPx: number;
  gapPx: number;
  /** The golden frame is 4 px on phone sizes, 5 px on computer sizes. */
  frame?: "phone" | "computer";
  label: string;
}) {
  const patches = buildQuilt(visibleFor(answers), answers, null, { golden });
  const framed = golden.length > 0;
  const outline = frame === "computer" ? "outline-[5px]" : "outline-4";
  return (
    <div
      role="img"
      aria-label={label}
      className={`inline-block flex-shrink-0 rounded-[6px] ${framed ? `${outline} outline outline-[#F2C14E] shadow-[0_12px_28px_rgba(226,165,40,0.35)]` : ""}`}
    >
      <Quilt patches={patches} answered={patches.length} patchPx={patchPx} gapPx={gapPx} memberGold />
    </div>
  );
}
