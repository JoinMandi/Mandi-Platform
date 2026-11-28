import Image from "next/image";

/** Square portrait for the public site. Falls back to an initials tile. */
export default function Portrait({
  name,
  initials,
  photo,
}: {
  name: string;
  initials: string;
  photo?: string;
}) {
  if (photo) {
    return (
      <Image
        src={photo}
        alt={name}
        width={800}
        height={800}
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        className="aspect-square w-full rounded-2xl object-cover"
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={name}
      className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl"
      style={{
        background:
          "radial-gradient(circle at 20% 15%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 42%), radial-gradient(circle at 80% 85%, rgba(103,60,51,0.18) 0%, rgba(103,60,51,0) 40%), linear-gradient(135deg,#FFD66B 0%,#FFAA4F 55%,#F47B4C 100%)",
      }}
    >
      <span className="font-word text-6xl font-extrabold text-brown/70 sm:text-7xl">
        {initials}
      </span>
    </div>
  );
}
