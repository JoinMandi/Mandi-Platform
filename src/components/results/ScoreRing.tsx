/** The MenoScore ring: an arc for her score around a cream centre. */
export default function ScoreRing({
  score,
  label,
  size,
  inner,
  arc,
  track,
  numberClass,
}: {
  score: number;
  label: string;
  size: number;
  inner: number;
  arc: string;
  track: string;
  numberClass: string;
}) {
  const stroke = (size - inner) / 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * c;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={arc}
          strokeWidth={stroke}
          strokeDasharray={`${filled} ${c}`}
          strokeLinecap="round"
        />
      </svg>
      <div
        className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full bg-cream"
        style={{ width: inner, height: inner }}
      >
        <span className={`font-bold leading-none text-brown ${numberClass}`}>{score}</span>
        <span className="mt-1 text-[10px] font-bold uppercase tracking-[1px] text-brown-warm">{label}</span>
      </div>
    </div>
  );
}
