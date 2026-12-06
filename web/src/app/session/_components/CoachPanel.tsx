"use client";

// The demo's view of what the voice coach does in the background: one color-coded card per action, newest at the bottom.
import { useEffect, useRef } from "react";
import { ArrowRight, Camera, ChatCircleDots, CheckCircle, FolderOpen, Monitor, User, Warning, Heartbeat, NotePencil, Robot, Siren, SlidersHorizontal, type Icon } from "@phosphor-icons/react";
import { useCoachActions, useLiveAngles, type CoachActionKind } from "@/lib/session/coach-activity";

const KIND: Record<CoachActionKind, { label: string; icon: Icon; card: string; tag: string }> = {
  screen: { label: "Screen", icon: Monitor, card: "border-white/10 bg-white/5 text-white/75", tag: "text-white/50" },
  camera: { label: "Body tracking", icon: Camera, card: "border-cyan-400/40 bg-cyan-400/10 text-cyan-50", tag: "text-cyan-300" },
  rep: { label: "Movement", icon: CheckCircle, card: "border-lime-400/40 bg-lime-400/10 text-lime-50", tag: "text-lime-300" },
  fault: { label: "Mistake detected", icon: Warning, card: "border-orange-400/70 bg-orange-500/20 text-orange-50", tag: "text-orange-300" },
  heard: { label: "Patient said", icon: User, card: "border-white/15 bg-white/10 text-white/85", tag: "text-white/55" },
  said: { label: "Coach said", icon: ChatCircleDots, card: "border-indigo-400/40 bg-indigo-400/10 text-indigo-50", tag: "text-indigo-300" },
  event: { label: "Page → coach", icon: ArrowRight, card: "border-white/10 bg-white/5 text-white/70", tag: "text-white/50" },
  control: { label: "Screen control", icon: SlidersHorizontal, card: "border-sky-400/50 bg-sky-400/15 text-sky-50", tag: "text-sky-300" },
  pain: { label: "Pain recorded", icon: Heartbeat, card: "border-amber-400/60 bg-amber-400/15 text-amber-50", tag: "text-amber-300" },
  read: { label: "Profile read", icon: FolderOpen, card: "border-violet-400/60 bg-violet-400/15 text-violet-50", tag: "text-violet-300" },
  note: { label: "Profile updated", icon: NotePencil, card: "border-emerald-400/60 bg-emerald-400/15 text-emerald-50", tag: "text-emerald-300" },
  escalated: { label: "Escalated to provider", icon: Siren, card: "border-red-400 bg-red-500/30 text-white", tag: "text-red-200" },
};

/** Shown as one compact line, so the coach's actions stand out. */
const SMALL = new Set<CoachActionKind>(["screen", "camera", "rep", "heard", "said", "event"]);

export function CoachPanel() {
  const actions = useCoachActions();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [actions.length]);

  return (
    <aside data-testid="coach-panel" aria-label="What the coach is doing in the background" className="fixed inset-y-0 right-0 z-50 hidden w-[320px] flex-col border-l border-white/10 bg-[#14121f]/92 font-mono text-[13px] text-white backdrop-blur lg:flex">
      <header className="border-b border-dashed border-white/20 px-4 py-3">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/90">
          <Robot size={18} weight="duotone" aria-hidden />
          Behind the scenes
          <span className="ml-auto size-2 animate-pulse rounded-full bg-emerald-400" aria-hidden />
        </p>
        <p className="mt-1 text-[12px] leading-snug text-white/55">Live view of what the system and the AI coach do in the background. The patient does not see this panel.</p>
      </header>
      <LiveAngles />
      <ol ref={list} className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-3">
        {actions.length === 0 && <li className="px-1 text-white/40">Nothing yet.</li>}
        {actions.map((a) => {
          const k = KIND[a.kind];
          return (
            <li key={a.id} data-kind={a.kind} className={`rounded-lg border px-3 py-2 ${k.card}`}>
              <p className={`flex items-center gap-1.5 text-[11px] uppercase tracking-wider ${k.tag}`}>
                <k.icon size={14} weight="bold" aria-hidden />
                {k.label}
                <span className="ml-auto normal-case tracking-normal text-white/40">{a.at}</span>
              </p>
              {SMALL.has(a.kind) ? (
                <p className="mt-1 line-clamp-3 text-[12px] leading-snug">{a.title}</p>
              ) : (
                <>
                  <p className="mt-1 font-sans text-[15px] font-semibold leading-snug">{a.title}</p>
                  {a.detail && <p className="mt-1 font-sans text-[13px] leading-snug opacity-85">{a.detail}</p>}
                  {a.tool && <p className="mt-1 text-[11px] opacity-55">{a.tool}()</p>}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

const deg = (v: number | null) => (v === null ? "--" : `${Math.round(v)}°`);

/** The joint angles as the camera measures them now, with the lines a stand is compared against. */
function LiveAngles() {
  const a = useLiveAngles();
  if (!a) return null;
  const full = a.fullDeg !== null && a.knee !== null && a.knee > a.fullDeg;
  return (
    <section data-testid="live-angles" aria-label="Joint angles measured now" className="border-b border-dashed border-white/20 px-4 py-3">
      <p className="text-[11px] uppercase tracking-wider text-cyan-300">Measured now</p>
      <div className="mt-1 grid grid-cols-3 gap-2 text-center">
        {(["knee", "hip", "trunk"] as const).map((j) => (
          <div key={j} className={`rounded-lg border px-1 py-1.5 ${j === "knee" && full ? "border-lime-400/60 bg-lime-400/15" : "border-white/10 bg-white/5"}`}>
            <p className="text-[22px] leading-none tabular-nums" data-testid={`live-${j}`}>{deg(a[j])}</p>
            <p className="mt-1 text-[11px] text-white/55">{j}</p>
          </div>
        ))}
      </div>
      {a.fullDeg !== null && (
        <p className="mt-2 text-[12px] leading-snug text-white/70">
          Knee peak: this stand <span className="tabular-nums text-white">{deg(a.peak)}</span>, last <span className="tabular-nums text-white">{deg(a.lastPeak)}</span>
          <br />
          Full stand above {a.fullDeg}°, attempt from {a.attemptDeg}°
        </p>
      )}
    </section>
  );
}
