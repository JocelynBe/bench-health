// Knee buddy: a soft lavender face whose expression follows the pain score.
// 0 is a wide smile with rosy cheeks; 10 is a frown with worried brows. With no score yet
// it wears a calm, gentle smile. Decorative: the score is always also said in words.

function mouth(pain: number | null): string {
  const c = pain == null ? 8 : 18 - pain * 3.4; // control point: + smiles, - frowns
  const w = pain == null ? 20 : 26 - Math.abs(c) * 0.25;
  return `M ${110 - w} 132 Q 110 ${132 + c} ${110 + w} 132`;
}

export function Buddy({ pain, className = "" }: { pain: number | null; className?: string }) {
  const p = pain ?? 2;
  const brow = p >= 6 ? Math.min(1, (p - 5) / 4) : 0; // 0 relaxed, 1 very worried
  const squint = p >= 9 ? 0.55 : 1;
  return (
    <svg viewBox="0 0 220 200" className={className} aria-hidden>
      <defs>
        <radialGradient id="buddy-fill" cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#d6cdfb" />
          <stop offset="100%" stopColor="var(--p-lav)" />
        </radialGradient>
      </defs>
      <path d="M110 14 C164 10 208 48 208 102 C208 156 168 190 110 190 C52 190 12 158 12 104 C12 50 56 18 110 14 Z" fill="url(#buddy-fill)" />
      {/* cheeks */}
      <ellipse cx="62" cy="122" rx="15" ry="9" fill="#f4a7c0" className="face-part" opacity={p <= 3 ? 0.55 : 0} />
      <ellipse cx="158" cy="122" rx="15" ry="9" fill="#f4a7c0" className="face-part" opacity={p <= 3 ? 0.55 : 0} />
      {/* brows */}
      <g className="face-part" opacity={brow}>
        <path d="M 64 80 L 92 70" stroke="var(--p-ink)" strokeWidth={5} strokeLinecap="round" />
        <path d="M 156 80 L 128 70" stroke="var(--p-ink)" strokeWidth={5} strokeLinecap="round" />
      </g>
      {/* eyes */}
      <g className="face-part" style={{ transform: `scaleY(${squint})`, transformOrigin: "110px 100px" }}>
        <ellipse cx="80" cy="100" rx="9" ry="12" fill="var(--p-ink)" />
        <ellipse cx="140" cy="100" rx="9" ry="12" fill="var(--p-ink)" />
        <circle cx="83" cy="95" r="3" fill="#fff" />
        <circle cx="143" cy="95" r="3" fill="#fff" />
      </g>
      <path d={mouth(pain)} style={{ d: `path("${mouth(pain)}")` }} className="face-part" fill="none" stroke="var(--p-ink)" strokeWidth={6} strokeLinecap="round" />
    </svg>
  );
}
