// A goniometer: the two-armed protractor a physical therapist uses to measure how far
// a knee bends. One arm stays still (the thigh); the other shows today's bend. The soft
// wedge is the whole bend, the dashed arm is where the member started, and the yellow
// arc is what they've gained. Scale runs 0° (straight) to 135° (a fully bent healthy knee).

const CX = 150;
const CY = 192;
const R = 160;
const MAX = 135;

function pt(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
}

function arc(from: number, to: number, r: number): string {
  const [x1, y1] = pt(from, r);
  const [x2, y2] = pt(to, r);
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 0 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

function wedge(to: number, r: number): string {
  return `M${CX},${CY} L${CX + r},${CY} ${arc(0, to, r).replace(/^M[^A]+/, "")} Z`;
}

export function Goniometer({ start, latest, className = "" }: { start: number; latest: number; className?: string }) {
  const s = Math.max(0, Math.min(MAX, start));
  const l = Math.max(0, Math.min(MAX, latest));
  const ticks = Array.from({ length: MAX / 15 + 1 }, (_, i) => i * 15);
  const [sx, sy] = pt(s, R - 6);
  const [lx, ly] = pt(l, R + 4);
  const [tx, ty] = pt(0, R + 4);
  const [labX, labY] = pt(MAX, R + 22);

  return (
    <svg viewBox="0 0 330 214" className={className} role="img" aria-label={`Knee bend: ${l} degrees now, up from ${s} degrees at the start.`}>
      {/* how far the knee bends today, as a soft wedge */}
      <path d={wedge(l, R)} fill="var(--p-lav)" fillOpacity={0.28} />

      {/* scale: hairline arc and light ticks every 15° */}
      <path d={arc(0, MAX, R)} fill="none" stroke="var(--p-line)" strokeWidth={1.5} />
      {ticks.map((t) => {
        const major = t % 45 === 0;
        const [x1, y1] = pt(t, R);
        const [x2, y2] = pt(t, R + (major ? 10 : 6));
        return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--p-muted)" strokeOpacity={major ? 0.9 : 0.45} strokeWidth={1.5} strokeLinecap="round" />;
      })}
      <text x={labX} y={labY} textAnchor="middle" fontSize={13} fill="var(--p-muted)">
        135°
      </text>

      {/* gain since the start */}
      {l > s && <path d={arc(s, l, R)} fill="none" stroke="var(--p-band)" strokeWidth={10} strokeLinecap="round" />}

      {/* arms: start (dashed), thigh (fixed), today */}
      <line x1={CX} y1={CY} x2={sx} y2={sy} stroke="var(--p-muted)" strokeWidth={2} strokeDasharray="5 6" strokeLinecap="round" />
      <line x1={CX} y1={CY} x2={tx} y2={ty} stroke="var(--p-ink)" strokeWidth={5} strokeLinecap="round" />
      <line x1={CX} y1={CY} x2={lx} y2={ly} stroke="var(--p-ink)" strokeWidth={5} strokeLinecap="round" />
      <circle cx={CX} cy={CY} r={9} fill="var(--p-surface)" stroke="var(--p-ink)" strokeWidth={4} />
    </svg>
  );
}
