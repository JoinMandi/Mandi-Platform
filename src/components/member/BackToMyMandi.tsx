import Link from "next/link";

const TONE = {
  /** On cream or white. */
  dark: "text-brown",
  /** On a brown bar. */
  light: "text-cream",
} as const;

/**
 * "← Back to My Mandi": the way home to /my-journey from a page a member can
 * reach that sits outside the member shell. Never printed. Presentation
 * only: the label arrives in her language.
 */
export function BackToMyMandi({ label, tone = "dark" }: { label: string; tone?: keyof typeof TONE }) {
  return (
    <Link
      href="/my-journey"
      className={`inline-block text-sm font-bold underline-offset-2 hover:underline print:hidden ${TONE[tone]}`}
    >
      <span aria-hidden>← </span>
      {label}
    </Link>
  );
}
