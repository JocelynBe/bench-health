"use client";
// The case the doctor is focused on, shared between the queue (middle column) and the voice agent
// (right column). The queue publishes the open case and what can be done to it; the voice agent
// reads it, talks about it, and calls the actions. This is the whole contract for the voice agent:
//
//   const { focus, transcript } = useFocus();
//   focus?.context          → plain-text briefing for the agent's prompt (situation, chart, recommendation)
//   focus?.actions.agree()  → carry out the recommendation
//   focus?.actions.disagree(reason?) → set it aside
//   focus?.actions.adjust("use 0.25 mg instead") → the agent redrafts the recommendation
//   focus?.actions.ask("why not a lab today?")   → an answer grounded in the chart
//   focus?.actions.next()   → open the next case
//   say({ from: "agent" | "doctor", text, caseId? }) → add a line to the shared transcript
//
// Each action resolves to one sentence the agent can speak back.
import { useSyncExternalStore } from "react";
import type { Signal } from "@/lib/inbox-agent";

export type { Signal };

export interface Recommendation {
  signals?: Signal[]; // what changed
  why?: string; // the case in plain words
  context?: string[]; // why it matters for this patient
  summary: string;
  actions: { type: string; text: string }[];
  reasoning?: string;
  facts?: string[];
}

export interface CaseActions {
  agree?: () => Promise<string>;
  disagree?: (reason?: string) => Promise<string>;
  adjust?: (instruction: string) => Promise<string>;
  ask?: (question: string) => Promise<string>;
  next?: () => void;
}

export interface FocusedCase {
  id: string;
  patient: string;
  tag: string; // "Escalation", "Care plan", "Next visit"…
  headline: string; // what's going on, one line
  recommendation: Recommendation | null; // null while the agent is still drafting
  context: string;
  actions: CaseActions;
}

export interface Line {
  from: "agent" | "doctor";
  text: string;
  at: number;
  caseId?: string;
  patient?: string;
}

interface State {
  focus: FocusedCase | null;
  transcript: Line[];
}

let state: State = { focus: null, transcript: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setFocus(focus: FocusedCase | null) {
  state = { ...state, focus };
  emit();
}

// The case defaults to the one in focus; pass it when the reply lands after the focus may have moved.
export function say(line: Omit<Line, "at">) {
  const caseId = line.caseId ?? state.focus?.id;
  const patient = line.patient ?? (caseId === state.focus?.id ? state.focus?.patient : undefined);
  state = { ...state, transcript: [...state.transcript, { ...line, caseId, patient, at: Date.now() }] };
  emit();
}

const server: State = { focus: null, transcript: [] };
export function useFocus(): State {
  return useSyncExternalStore(subscribe, () => state, () => server);
}
