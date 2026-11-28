/** Pill link to a person's LinkedIn or Instagram profile. */
export default function SocialLink({
  href,
  name,
  network = "linkedin",
}: {
  href: string;
  name: string;
  network?: "linkedin" | "instagram";
}) {
  const label = network === "linkedin" ? "LinkedIn" : "Instagram";

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={`${name} on ${label}`}
      className="mt-1 inline-flex items-center gap-2 self-start rounded-full border-[1.5px] border-cream-deep bg-white px-4 py-2.5 text-sm font-bold text-brown no-underline shadow-[0_4px_12px_rgba(140,60,30,0.08)]"
    >
      {network === "linkedin" ? (
        <svg aria-hidden viewBox="0 0 24 24" fill="#0A66C2" className="h-4 w-4">
          <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9V21H9z" />
        </svg>
      ) : (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="#C13584"
          strokeWidth="2"
          className="h-4 w-4"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="#C13584" stroke="none" />
        </svg>
      )}
      {label}
    </a>
  );
}
