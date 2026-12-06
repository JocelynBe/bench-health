"use client";

// The coach, on screen through the whole session: standing while talking, and showing the movement when asked.
import { useEffect, useMemo, useState } from "react";
import { CoachAvatar } from "./CoachAvatar";
import type { ExerciseReference } from "@/lib/session/steps";

/** `demo`: the whole movement on a loop. `step`: holding the position of one practice step. */
export type AvatarShow = { mode: "stand"; wide?: boolean } | { mode: "demo" } | { mode: "step"; step: number };

const SLOW = 2;

export function SessionAvatar({ reference, show }: { reference?: ExerciseReference; show: AvatarShow }) {
  const frames = useMemo(() => reference?.timeline ?? [], [reference]);
  const demo = show.mode === "demo" && frames.length > 0;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!demo) return;
    const last = i >= frames.length - 1;
    // The starting position and the end of the rep are each held for a moment.
    const wait = last || i === 0 ? 1200 : (frames[i + 1].t_ms - frames[i].t_ms) * SLOW;
    const id = setTimeout(() => setI(last ? 0 : i + 1), wait);
    return () => clearTimeout(id);
  }, [demo, i, frames]);

  const frame = demo ? frames[i] : show.mode === "step" && reference?.steps[show.step] ? frames[reference.steps[show.step].frame] : null;
  const at = reference?.steps.findIndex((s) => s.frame >= i) ?? -1;
  const name = demo && reference ? reference.steps[at < 0 ? reference.steps.length - 1 : at].name : null;
  // Over the camera picture the coach is on the left, clear of the patient in the middle, and larger for the demonstration.
  const place = demo
    ? "bottom-0 left-0 h-[78vh]"
    : show.mode === "stand" && !show.wide
      ? "bottom-0 right-0 h-[46vh] lg:right-[300px]"
      : "bottom-0 left-0 h-[64vh]";
  return (
    <div className={`pointer-events-none fixed z-20 flex aspect-[3/4] flex-col ${place}`}>
      <CoachAvatar full frame={frame} seat={frames[0]} className="min-h-0 flex-1" />
      {name && (
        <p className="serif absolute inset-x-0 -top-2 text-center text-[36px] leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] sm:text-[48px]" data-testid="demo-step">{name}</p>
      )}
    </div>
  );
}
