// What the voice coach does behind the scenes during a session, kept for the on-screen activity panel.
import { useSyncExternalStore } from "react";

export type CoachActionKind = "screen" | "camera" | "rep" | "fault" | "heard" | "said" | "event" | "control" | "pain" | "read" | "note" | "escalated";
export interface CoachAction {
  id: number;
  at: string;
  kind: CoachActionKind;
  title: string;
  /** The tool the coach called, when it was one. */
  tool?: string;
  detail?: string;
}

let actions: CoachAction[] = [];
const listeners = new Set<() => void>();
const NONE: CoachAction[] = [];

export function logCoachAction(a: Omit<CoachAction, "id" | "at">) {
  actions = [...actions, { ...a, id: actions.length + 1, at: new Date().toLocaleTimeString("en-US", { hour12: false }) }];
  listeners.forEach((l) => l());
}

export function resetCoachActions() {
  actions = [];
  listeners.forEach((l) => l());
}

export function useCoachActions() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => actions,
    () => NONE,
  );
}

/** Joint angles measured right now, in degrees, for the panel's live readout. */
export interface LiveAngles {
  knee: number | null;
  hip: number | null;
  trunk: number | null;
  /** Highest knee angle of the stand in progress, and of the last one that ended. */
  peak: number | null;
  lastPeak: number | null;
  /** The knee angles a stand is compared against. */
  fullDeg: number | null;
  attemptDeg: number | null;
}

let live: LiveAngles | null = null;
const liveListeners = new Set<() => void>();

export function setLiveAngles(a: LiveAngles | null) {
  live = a;
  liveListeners.forEach((l) => l());
}

export function useLiveAngles() {
  return useSyncExternalStore(
    (l) => {
      liveListeners.add(l);
      return () => liveListeners.delete(l);
    },
    () => live,
    () => null,
  );
}
