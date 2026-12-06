"use client";

// The video session: Ready -> Camera check -> for each exercise (Up next -> Exercise) -> Pain after -> Done.
// Camera-counted exercises advance on their own, since the patient stands away from the screen.
import { reportsRedFlag } from "@/lib/rules";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Armchair, CheckCircle, FolderOpen, Hand, Heartbeat, Microphone, MicrophoneSlash, NotePencil, Play, Siren, SkipForward, type Icon } from "@phosphor-icons/react";
import type { CheckinRequest, CheckinResponse, ProfileNodeResponse, ProfileSkeletonResponse } from "@/lib/api-types";
import type { ExerciseResult, SessionPayload, SessionResults } from "@/lib/types";
import { debugLog, openDebugLog, startDebugLog } from "@/lib/session/debug-log";
import { hipAngleDeg, kneeAngleDeg, trunkLeanDeg, type PoseFrame, type Side } from "@/lib/session/angles";
import { EXERCISES, instructionsFor } from "@/lib/exercises";
import { REST_SECONDS, TRACKED } from "@/lib/session/exercises";
import { FaultDetector, MedianFilter, RepCounter, type Fault, type KneeState, type RepRule } from "@/lib/session/reps";
import { REFERENCES, stepMatched } from "@/lib/session/steps";
import { Buddy } from "@/app/m/_components/Buddy";
import { painWords } from "@/app/m/_components/painScale";
import { EmergencyNote, PrimaryButton, Problem, SecondaryButton, focus } from "@/app/m/_components/ui";
import { isVisible, PoseStage, type StageStatus } from "./PoseStage";
import { SessionAvatar, type AvatarShow } from "./SessionAvatar";
import { useCoach, type CoachStatus, type CoachTools } from "./useCoach";
import { CoachPanel } from "./CoachPanel";
import { logCoachAction, resetCoachActions, setLiveAngles, type CoachActionKind } from "@/lib/session/coach-activity";

type Exercise = SessionPayload["exercises"][number];
type Phase = "ready" | "pain_stop" | "check" | "next" | "tutorial" | "exercise" | "pain_after" | "finished" | "saving" | "save_failed" | "talk" | "done";

/** Something the coach did during the talk after the exercises, shown to the patient as it happens. */
type Activity = { kind: "pain" | "read" | "note" | "escalated"; title: string; detail?: string };
type Load = { kind: "loading" } | { kind: "bad_link" } | { kind: "failed" } | { kind: "ready"; session: SessionPayload };

const SEVERE_PAIN = 8; // SPEC.md 6.2
const BODY_SEEN_MS = 1500;
// The starting position of a tutorial counts once it is held this long. Later steps count as soon as they are reached.
const STEP_HOLD_MS = 400;
/** Leaning forward means the trunk tips at least this much further than it did when sitting tall. */
const LEAN_EXTRA_DEG = 8;
const FIRST_SET_SECONDS = 10;
const FAULT_CUE_MS = 6000;
const STEP_EVENT_MS = 700;
// Incomplete reps are not judged this soon after a set starts: the patient is still settling on the chair.
const SET_SETTLE_MS = 3000;
const CAMERA_PHASES: Phase[] = ["check", "next", "tutorial", "exercise"];

const withKnee = (text: string, knee: string) => text.replaceAll("{knee}", knee === "both" ? "sore" : knee);

function legVisibility(frame: PoseFrame, side: Side): number {
  const j = { left: [23, 25, 27], right: [24, 26, 28] }[side];
  return Math.min(...j.map((i) => frame.landmarks[i]?.visibility ?? 0));
}

/** What the patient should change so the whole body is in view, or null when it is. */
interface LiveState {
  at: number;
  /** Highest knee angle of the stand in progress, and of the last one that ended. */
  now: number | null;
  last: number | null;
}

/** Updates the panel's live angle readout, a few times a second. */
function showAngles(p: LiveState, tracked: { rule: RepRule; faults: Fault[] } | undefined, frame: PoseFrame, side: Side, knee: number | null) {
  const rule = tracked?.rule;
  if (rule && knee !== null) {
    if (knee < rule.bentBelowDeg) {
      if (p.now !== null) p.last = p.now;
      p.now = null;
    } else p.now = Math.max(p.now ?? 0, knee);
  }
  const t = performance.now();
  if (t - p.at < 150) return;
  p.at = t;
  const f = tracked?.faults[0];
  setLiveAngles({ knee, hip: hipAngleDeg(frame, side), trunk: trunkLeanDeg(frame), peak: p.now, lastPeak: p.last, fullDeg: f?.fullDeg ?? rule?.straightAboveDeg ?? null, attemptDeg: f?.attemptDeg ?? null });
}

function bodyHint(frame: PoseFrame | null): string | null {
  if (!frame) return "Stand where the camera can see you";
  const p = frame.landmarks;
  if (!isVisible(p[0]) || p[0].y < 0.02) return "Step back so I can see your head";
  if (!isVisible(p[27]) || !isVisible(p[28]) || Math.max(p[27].y, p[28].y) > 0.98) return "Step back so I can see your feet";
  return null;
}

function beep(ctx: AudioContext | null, hz: number, seconds = 0.12) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export function Session({ sessionId, token }: { sessionId: string; token: string }) {
  const [load, setLoad] = useState<Load>(token ? { kind: "loading" } : { kind: "bad_link" });
  const [avatar, setAvatar] = useState<AvatarShow>({ mode: "stand" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) setLoad({ kind: "ready", session: await res.json() });
        else setLoad({ kind: res.status === 404 ? "bad_link" : "failed" });
      })
      .catch(() => !cancelled && setLoad({ kind: "failed" }));
    return () => {
      cancelled = true;
    };
  }, [sessionId, token, attempt]);

  if (load.kind === "loading") return null;
  if (load.kind !== "ready")
    return (
      <Page>
        <Problem badLink={load.kind === "bad_link"} onRetry={() => { setLoad({ kind: "loading" }); setAttempt((n) => n + 1); }} />
      </Page>
    );
  if ((load.session as SessionPayload & { status?: string }).status === "completed")
    return (
      <Page>
        <div className="card flex flex-col items-start gap-5 p-8 sm:p-10">
          <h1 className="text-[38px] leading-[1.1]">This session is already done.</h1>
          <p className="text-(--p-muted)">Your results are saved.</p>
          <PrimaryButton href={`/m/${encodeURIComponent(token)}`}>Back to home</PrimaryButton>
        </div>
      </Page>
    );
  return (
    <>
      <Run session={load.session} token={token} onAvatar={setAvatar} />
      <SessionAvatar reference={avatarReference(load.session)} show={avatar} />
      <CoachPanel />
    </>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  // On wide screens the right side is kept free for the coach's activity panel.
  return (
    <div className="lg:pr-[320px]">
      <main className="mx-auto flex w-full max-w-3xl flex-col px-5 pb-20 pt-8 sm:px-8 lg:pt-14">{children}</main>
    </div>
  );
}

const PHASE_LABEL: Partial<Record<Phase, string>> = {
  ready: "Ready screen: today's exercises and pain before",
  pain_stop: "Too much pain to exercise today",
  check: "Camera check",
  pain_after: "Asking for pain after stopping",
  saving: "Saving the results",
  save_failed: "Saving failed",
  talk: "Results saved. Talk after the exercises",
  done: "Session closed",
};

/** The movement the avatar can show: the first exercise of the session that has a reference, or sit to stand, which `Run` falls back to. */
function avatarReference(session: SessionPayload) {
  for (const e of session.exercises) if (REFERENCES[e.exercise_id]) return REFERENCES[e.exercise_id];
  return REFERENCES.sit_to_stand;
}

function Run({ session, token, onAvatar }: { session: SessionPayload; token: string; onAvatar: (show: AvatarShow) => void }) {
  const home = `/m/${encodeURIComponent(token)}`;
  // TEMPORARY, for testing: every session runs sit to stand only, one set of 5, whatever the plan says.
  const exercises = useMemo(() => {
    const planned = session.exercises.filter((e) => e.exercise_id === "sit_to_stand");
    if (planned.length) return planned.map((e) => ({ ...e, sets: 1, reps: 5 }));
    return [{
      exercise_id: "sit_to_stand" as const,
      name: EXERCISES.sit_to_stand.name,
      level: 1,
      sets: 1,
      reps: 5,
      hold_seconds: 0,
      instructions: instructionsFor("sit_to_stand", 1, session.member.knee),
      coaching_notes: "",
    }];
  }, [session.exercises, session.member.knee]);
  const knee = session.member.knee;

  const [phase, setPhase] = useState<Phase>("ready");
  const [painBefore, setPainBefore] = useState<number | null>(null);
  const [painAfter, setPainAfter] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [set, setSet] = useState(1);
  const [reps, setReps] = useState(0);
  const [kneeState, setKneeState] = useState<KneeState>("unknown");
  const [stage, setStage] = useState<StageStatus>("starting");
  const [hint, setHint] = useState<string | null>("Stand where the camera can see you");
  const [countdown, setCountdown] = useState(0);
  const [summary, setSummary] = useState<ExerciseResult[]>([]);
  const [step, setStep] = useState(0);
  const [faultCue, setFaultCue] = useState<string | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  /** What the coach can do to the session. */
  const coachTools = useRef<CoachTools>({});
  const coach = useCoach(token, coachTools);
  const coachLive = coach.status === "speaking" || coach.status === "listening";
  const { tell, event } = coach;

  useEffect(() => startDebugLog(session.session_id, token), [session.session_id, token]);
  useEffect(() => debugLog("page", `phase: ${phase}`, { exercise: index + 1, set, step: phase === "tutorial" ? step + 1 : undefined }), [phase, index, set, step]);
  useEffect(() => debugLog("camera", `status: ${stage}`), [stage]);
  useEffect(() => debugLog("pose", `body check: ${hint ?? "whole body in view"}`), [hint]);
  const lastAngleLog = useRef(0);
  const setStartedAt = useRef(0);
  useEffect(() => {
    if (phase === "exercise") setStartedAt.current = performance.now();
    if (phase !== "ready") openDebugLog();
  }, [phase]);
  const lastAttempt = useRef<FaultDetector["last"]>(null);

  const startedAt = useRef("");
  const audio = useRef<AudioContext | null>(null);
  const results = useRef<ExerciseResult[]>([]);
  /** How many exercises the patient reached. Later ones are left out of the saved results. */
  const reached = useRef(0);
  const counter = useRef(new RepCounter());
  const filter = useRef(new MedianFilter());
  const faults = useRef<FaultDetector | null>(null);
  /** Why the patient stopped, in their words, as told to the coach. Saved for the care team. */
  const stopReason = useRef("");
  /** The coach just corrected a fault, so the next good rep earns praise. */
  const corrected = useRef(false);
  /** The coach did the talk after the exercises, so it has already said goodbye. */
  const talked = useRef(false);
  const measured = useRef<Side | null>(null);
  const bodySeenSince = useRef<number | null>(null);
  const stepSeenSince = useRef<number | null>(null);
  const sittingTrunk = useRef<number | null>(null);
  const practiceLoggedAt = useRef(0);
  const live = useRef<LiveState>({ at: 0, now: null, last: null });
  const onFrame = useRef<(frame: PoseFrame | null) => void>(() => {});

  const exercise: Exercise | undefined = exercises[index];
  const tracked = exercise ? TRACKED[exercise.exercise_id] : undefined;
  const reference = exercise ? REFERENCES[exercise.exercise_id] : undefined;
  const hasReference = !!reference;
  useEffect(() => {
    if (phase === "next" && hasReference && set === 1) onAvatar({ mode: "demo" });
    else if (phase === "tutorial" && hasReference) onAvatar({ mode: "step", step });
    else onAvatar({ mode: "stand", wide: phase === "check" || phase === "next" || phase === "exercise" });
  }, [phase, hasReference, set, step, onAvatar]);
  const cameraOn = CAMERA_PHASES.includes(phase);
  useEffect(() => {
    if (!cameraOn) setLiveAngles(null);
  }, [cameraOn]);
  // The same moments, for the activity panel.
  useEffect(() => {
    const e = exercises[index];
    const title =
      phase === "next" ? (set === 1 ? `Introducing exercise ${index + 1}: ${e?.name}` : `Rest before set ${set}`)
      : phase === "tutorial" ? `Practice step ${step + 1}: ${reference?.steps[step]?.name ?? ""}`
      : phase === "exercise" ? `Set ${set} started: counting reps`
      : PHASE_LABEL[phase];
    if (title) logCoachAction({ kind: "screen", title });
  }, [phase, index, set, step, exercises, reference]);
  useEffect(() => {
    if (cameraOn && stage === "tracking") logCoachAction({ kind: "camera", title: hint ? `Body not fully in view: ${hint}` : "Whole body in view, tracking joints" });
  }, [hint, stage, cameraOn]);

  /** After the countdown: practise the steps once before the first set, when the exercise has a reference. */
  const startSet = useCallback(() => {
    setStep(0);
    stepSeenSince.current = null;
    setPhase(reference && set === 1 ? "tutorial" : "exercise");
  }, [reference, set]);

  const resultFor = (i: number) => results.current[i];
  const api = (path: string) => `/api/sessions/${encodeURIComponent(session.session_id)}/${path}${path.includes("?") ? "&" : "?"}t=${encodeURIComponent(token)}`;
  const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  /** Something the coach did: always on the activity panel, and on the patient's own cards unless `shown` is false. */
  const did = (a: { kind: CoachActionKind; title: string; detail?: string }, tool?: string, shown = true) => {
    logCoachAction({ ...a, tool });
    if (!shown || a.kind === "event" || a.kind === "control") return;
    const card = a as Activity;
    debugLog("page", `shown to the patient: ${a.title}`, a.detail ? { detail: a.detail } : undefined);
    // The same thing done twice (a corrected pain number, a second look at a node) replaces its card.
    setActivity((all) => [...all.filter((x) => x.kind !== a.kind || (a.kind !== "pain" && a.kind !== "escalated" && x.title !== a.title)), card]);
  };

  /** After the exercises: the pain the patient reports is the session's check-in. */
  const recordPainAfter = async (level: number): Promise<CheckinResponse | null> => {
    try {
      const res = await post(`/api/checkins?t=${encodeURIComponent(token)}`, { pain: level, session_id: session.session_id, source: "session" } satisfies CheckinRequest);
      if (!res.ok) return null;
      setPainAfter(level);
      did({ kind: "pain", title: `Pain recorded: ${level} out of 10`, detail: painWords(level) });
      return (await res.json()) as CheckinResponse;
    } catch {
      return null;
    }
  };

  const plan = exercises.map((e) => `${e.name.toLowerCase()}, ${e.sets} ${e.sets === 1 ? "set" : "sets"} of ${e.reps}`).join("; ");
  const CAMERA_LINE = "Step back until the camera can see all of you, from your head to your feet, with your chair behind you.";

  /** The coach joins with a summary of the profile and the list of nodes it can open. `opening` is what it says after hello. */
  const startCoach = (opening: string, pain: number | null) =>
    fetch(api("profile"))
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const p = (await res.json()) as ProfileSkeletonResponse;
        return `${p.summary}\nNodes you can open with open_profile_node:\n${p.nodes.map((n) => `- ${n.id}: ${n.title} (${n.summary})`).join("\n")}`;
      })
      .catch(() => "The profile could not be loaded.")
      .then((profile) => coach.start({ first_name: session.member.first_name, knee, pain_before: pain ?? "not asked yet", plan, opening, profile }));

  // The coach joins as soon as the page opens, and leads from the ready screen on.
  const joined = useRef(false);
  useEffect(() => {
    if (joined.current) return;
    joined.current = true;
    resetCoachActions();
    void startCoach(`Today we're doing ${plan}. Before we start, how does your ${knee} knee feel right now, from zero to ten?`, null);
  });

  const begin = (pain: number | null = painBefore, blocked = false) => {
    startedAt.current = new Date().toISOString();
    results.current = exercises.map((e) => ({
      exercise_id: e.exercise_id,
      level: e.level,
      reps_target: e.sets * e.reps,
      reps_completed: 0,
      form_score: 0,
      max_knee_flexion_deg: null,
      min_knee_extension_deg: null,
      stopped_early: true,
      notes: "",
    }));
    try {
      audio.current = new AudioContext();
    } catch {}
    // Too much pain, or a serious problem reported before starting: no exercises today.
    const severe = blocked || (pain !== null && pain >= SEVERE_PAIN);
    // Already talking: it is told to move on. Not connected (sound blocked until now, or it dropped): it joins here.
    if (coachLive) {
      if (!severe) event(`The exercises are starting, with pain ${pain} out of 10 before. The browser may ask to use the camera. Tell them: ${CAMERA_LINE}`);
    } else if (!severe) void startCoach(CAMERA_LINE, pain);
    setPhase(severe ? "pain_stop" : "check");
  };

  /** Pain before the session, from a tap or from the coach. */
  const choosePainBefore = (n: number, byCoach: boolean) => {
    setPainBefore(n);
    if (!byCoach && coachLive)
      event(
        n >= SEVERE_PAIN
          ? `The patient tapped ${n} out of 10 for their pain right now. That is too much to exercise today: tell them kindly, and that pressing Start will let their care team know.`
          : `The patient tapped ${n} out of 10 for their pain right now. Acknowledge it in a few words and ask if they are ready to start. When they say yes, call start_now.`,
      );
  };

  const upNext = useCallback((i: number, s: number, seconds: number) => {
    setIndex(i);
    setSet(s);
    setReps(0);
    setKneeState("unknown");
    const t = TRACKED[exercises[i]?.exercise_id];
    counter.current = new RepCounter(t?.rule);
    filter.current = new MedianFilter();
    faults.current = t?.faults[0] ? new FaultDetector(t.rule, t.faults[0]) : null;
    // All done: pain after the session is asked by the portal's check-in (SPEC 7.2).
    if (i >= exercises.length) return setPhase("finished");
    reached.current = i + 1;
    setCountdown(seconds);
    setPhase("next");
  }, [exercises]);

  /** Folds the counter's readings for the set that just ended into the exercise's result. */
  const closeSet = useCallback((i: number, repsDone: number) => {
    const r = resultFor(i);
    const c = counter.current;
    r.reps_completed += repsDone;
    // Knee angle is 180 when straight; results use 0 for straight.
    if (c.minDeg !== null) r.max_knee_flexion_deg = Math.max(r.max_knee_flexion_deg ?? 0, Math.round(180 - c.minDeg));
    if (c.maxDeg !== null) r.min_knee_extension_deg = Math.min(r.min_knee_extension_deg ?? 180, Math.max(0, Math.round(180 - c.maxDeg)));
  }, []);

  const finishSet = useCallback(() => {
    const e = exercises[index];
    closeSet(index, counter.current.reps);
    beep(audio.current, 1320, 0.3);
    if (set < e.sets) return upNext(index, set + 1, REST_SECONDS);
    const r = resultFor(index);
    r.stopped_early = false;
    // The camera only checks that each rep reached the full range, not how it was done.
    r.form_score = 1;
    r.notes = "Reps counted by camera. Form not assessed.";
    upNext(index + 1, 1, FIRST_SET_SECONDS);
  }, [exercises, index, set, closeSet, upNext]);

  /** For exercises the camera does not count: the patient says they did it. */
  const markDone = () => {
    const r = resultFor(index);
    r.reps_completed = r.reps_target;
    r.stopped_early = false;
    r.notes = "Not tracked by camera. Marked done by the patient.";
    upNext(index + 1, 1, FIRST_SET_SECONDS);
  };

  const skip = () => {
    // Practice can be replayed in the middle of a set, so its reps count too.
    if ((phase === "exercise" || phase === "tutorial") && tracked) closeSet(index, counter.current.reps);
    resultFor(index).notes = "Skipped by the patient.";
    upNext(index + 1, 1, FIRST_SET_SECONDS);
  };

  const stop = () => {
    if ((phase === "exercise" || phase === "tutorial") && tracked) closeSet(index, counter.current.reps);
    resultFor(index).notes = "Stopped by the patient: this hurts.";
    setPhase("pain_after");
  };

  // Per-frame logic. Kept in a ref so the camera loop always calls the latest version.
  useEffect(() => {
    onFrame.current = (frame) => {
      if (phase === "check") {
        const h = bodyHint(frame);
        setHint(h);
        const now = performance.now();
        if (h) bodySeenSince.current = null;
        else if (bodySeenSince.current === null) bodySeenSince.current = now;
        else if (now - bodySeenSince.current > BODY_SEEN_MS) {
          bodySeenSince.current = null;
          beep(audio.current, 880);
          upNext(0, 1, FIRST_SET_SECONDS);
        }
        return;
      }
      if ((phase !== "exercise" && phase !== "tutorial") || !tracked || !frame) return;
      // Measure the affected leg when the plan names one side; otherwise the leg the camera sees better.
      let side: Side = measured.current ?? "left";
      if (knee === "left" || knee === "right") side = knee;
      else {
        const other: Side = side === "left" ? "right" : "left";
        if (legVisibility(frame, other) > legVisibility(frame, side) + 0.15) side = other;
      }
      measured.current = side;
      if (phase === "tutorial") {
        const target = reference?.steps[step];
        if (!target) return setPhase("exercise");
        const [k, h, t] = [kneeAngleDeg(frame, side), hipAngleDeg(frame, side), trunkLeanDeg(frame)];
        showAngles(live.current, tracked, frame, side, k);
        const now = performance.now();
        if (now - practiceLoggedAt.current > 500) {
          practiceLoggedAt.current = now;
          debugLog("pose", `practice step ${step + 1} (${target.id}) angles`, { kneeDeg: k === null ? null : Math.round(k), hipDeg: h === null ? null : Math.round(h), trunkDeg: t === null ? null : Math.round(t), sittingTrunkDeg: sittingTrunk.current === null ? null : Math.round(sittingTrunk.current) });
        }
        // Leaning forward is judged against how this person sits, not only against a fixed angle.
        const leaning = target.id !== "lean_forward" || t === null || t >= (sittingTrunk.current ?? 0) + LEAN_EXTRA_DEG;
        if (legVisibility(frame, side) < 0.5 || k === null || h === null || t === null || !leaning || !stepMatched(target, { knee: k, hip: h, trunk: t }))
          stepSeenSince.current = null;
        else if (target.role === "start" && now - (stepSeenSince.current ??= now) <= STEP_HOLD_MS) return;
        else {
          stepSeenSince.current = null;
          if (target.role === "start") sittingTrunk.current = t;
          debugLog("page", `practice step ${step + 1} (${target.id}) matched`, { kneeDeg: Math.round(k), hipDeg: Math.round(h), trunkDeg: Math.round(t), sittingTrunkDeg: sittingTrunk.current === null ? null : Math.round(sittingTrunk.current) });
          beep(audio.current, 880);
          if (step + 1 >= reference.steps.length) setPhase("exercise");
          else setStep(step + 1);
        }
        return;
      }
      const c = counter.current;
      const before = c.reps;
      const angle = filter.current.push(legVisibility(frame, side) >= 0.5 ? kneeAngleDeg(frame, side) : null);
      const stateBefore = c.state;
      showAngles(live.current, tracked, frame, side, angle);
      c.update(angle);
      setKneeState(c.state);
      const nowMs = performance.now();
      if (c.state !== stateBefore) debugLog("reps", `knee ${stateBefore} -> ${c.state}`, { kneeDeg: angle === null ? null : Math.round(angle), reps: c.reps });
      else if (nowMs - lastAngleLog.current > 500) {
        lastAngleLog.current = nowMs;
        debugLog("pose", "knee angle", { kneeDeg: angle === null ? null : Math.round(angle), side, legVisibility: Number(legVisibility(frame, side).toFixed(2)), state: c.state });
      }
      const settled = nowMs - setStartedAt.current >= SET_SETTLE_MS;
      // Also after a practice replayed in the middle of a set: short reps from before it no longer count.
      if (!settled) faults.current?.reset();
      const fired = settled && (faults.current?.update(angle) ?? false);
      const attempt = faults.current?.last ?? null;
      if (attempt && attempt !== lastAttempt.current) {
        lastAttempt.current = attempt;
        const f = tracked.faults[0];
        debugLog("fault", `movement ended, peak ${attempt.peakDeg} deg: ${attempt.result}`, { attemptDeg: f.attemptDeg, fullDeg: f.fullDeg, shortInARow: faults.current?.streak, needed: f.inARow, fired });
        if (attempt.result === "short") logCoachAction({ kind: "fault", title: `Incomplete rep: knee reached ${attempt.peakDeg}°, a full one needs ${f.fullDeg}°`, detail: `${faults.current?.streak} in a row, correction after ${f.inARow}` });
      }
      if (fired) {
        const fault = tracked.faults[0];
        debugLog("fault", `FAULT ${fault.id}: screen shows "${fault.cue}"`);
        logCoachAction({ kind: "fault", title: fault.cue, detail: `${fault.inARow} incomplete reps in a row. The screen shows the cue and the coach is told to correct it.` });
        setFaultCue(fault.cue);
        corrected.current = true;
        event(`${fault.coach} Give one short, kind correction now.`);
      }
      if (c.reps !== before) {
        const target = exercises[index].reps;
        debugLog("reps", `rep ${c.reps} of ${target} counted`, { afterCorrection: corrected.current });
        logCoachAction({ kind: "rep", title: `Rep ${c.reps} of ${target} counted${corrected.current ? ", done properly after the correction" : ""}` });
        setReps(c.reps);
        const praise = corrected.current;
        corrected.current = false;
        if (c.reps >= target) return finishSet();
        beep(audio.current, 880);
        if (praise) {
          event(`Rep ${c.reps} of ${target} done, and this one was done properly, right after your correction. Tell them that was exactly right, in a few words.`);
        } else if (c.reps === Math.ceil(target / 2)) event(`Rep ${c.reps} of ${target} done: halfway through the set. Encourage them in a few words.`);
        else tell(`Rep ${c.reps} of ${target} done.`);
      }
    };
  });

  useEffect(() => {
    if (phase !== "exercise" && phase !== "tutorial") measured.current = null;
  }, [phase]);

  useEffect(() => {
    if (!faultCue) return;
    const id = setTimeout(() => setFaultCue(null), FAULT_CUE_MS);
    return () => clearTimeout(id);
  }, [faultCue]);

  // Tell the coach what stage the session is in, so it can lead the patient through it.
  useEffect(() => {
    const e = exercises[index];
    if (phase === "next" && e && set === 1)
      event(
        `The camera sees the whole body. Exercise ${index + 1} of ${exercises.length} is ${e.name}: ${e.sets} sets of ${e.reps}. ` +
          `Introduce it and tell them how to set up: ${withKnee(tracked?.position ?? e.instructions, knee)} ` +
          (reference ? "The screen shows the steps. A short practice of the steps comes first, in a few seconds." : ""),
      );
    else if (phase === "next" && e) event(`Set ${set - 1} of ${e.sets} is done. They rest for ${REST_SECONDS} seconds before set ${set}. Praise them briefly and tell them to rest.`);
    else if (phase === "tutorial" && reference?.steps[step]) {
      const s = reference.steps[step];
      // A step passed at once is never announced: the coach would go back to it and fall a step behind.
      const id = setTimeout(
        () => event(`Practice, step ${step + 1} of ${reference.steps.length}: "${s.name}". The screen shows a figure in that position. Tell them what to do: ${s.cue}`),
        STEP_EVENT_MS,
      );
      return () => clearTimeout(id);
    } else if (phase === "exercise" && e)
      event(`${set === 1 && reference ? "The practice is done. " : ""}Set ${set} of ${e.sets} starts now: ${e.reps} reps. Tell them to begin.`);
    else if (phase === "pain_after") event("The exercises have stopped. Ask how the knee feels now, from 0 to 10, then call record_pain with the answer.");
    else if (phase === "talk") {
      if (talked.current) return;
      talked.current = true;
      event(
        painAfter === null
          ? "The exercises are finished and saved. Say well done in a few words, then ask how they feel and how the knee feels now. Follow \"After the exercises\"."
          : `The exercises are stopped and saved, with pain ${painAfter} out of 10 recorded. Do not ask for the number again. Follow "After the exercises" from there.`,
      );
    } else if (phase === "done" && !talked.current)
      event(
        painAfter === null
          ? "The exercises are finished and saved. Tell them well done, and that the screen now has a short check-in about how the knee feels. Then say a short, warm goodbye. Do not ask for a pain number."
          : "The results are saved and the care team can see them. Say a short, warm goodbye.",
      );
    else if (phase === "save_failed") tell("Saving the results failed. The screen shows a Try again button.");
  }, [phase, index, set, step, exercises, tracked, reference, knee, painAfter, event, tell]);

  useEffect(() => {
    if (phase === "check" && hint) tell(`Camera check, the screen says: ${hint}.`);
  }, [phase, hint, tell]);

  useEffect(() => {
    if (stage === "lost" && (phase === "exercise" || phase === "tutorial")) tell("The camera cannot see the patient clearly right now.");
  }, [stage, phase, tell]);

  // Hang up a little after the goodbye.
  const endCoach = coach.end;
  useEffect(() => {
    if (phase !== "done") return;
    const id = setTimeout(endCoach, 15000);
    return () => clearTimeout(id);
  }, [phase, endCoach]);

  // "Up next" countdown, then the exercise starts on its own.
  useEffect(() => {
    if (phase !== "next") return;
    const id = setTimeout(() => (countdown <= 1 ? startSet() : setCountdown(countdown - 1)), 1000);
    return () => clearTimeout(id);
  }, [phase, countdown, startSet]);

  const save = useCallback(async (pain: number | null) => {
    const planOrder = (id: string) => session.exercises.findIndex((e) => e.exercise_id === id);
    setPhase("saving");
    setSummary(results.current.slice(0, reached.current));
    const body: SessionResults = {
      started_at: startedAt.current,
      ended_at: new Date().toISOString(),
      pain_before: painBefore,
      pain_after: pain,
      // Saved in the plan's order, which the member progress numbers rely on.
      exercises: results.current.slice(0, reached.current).sort((a, b) => planOrder(a.exercise_id) - planOrder(b.exercise_id)),
      member_comments: stopReason.current,
    };
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(session.session_id)}/results?t=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      // With the voice coach there, it now talks with the patient about how they feel. Without it, the portal's check-in does.
      setPhase(!res.ok ? "save_failed" : coachLive ? "talk" : "done");
      return res.ok;
    } catch {
      setPhase("save_failed");
      return false;
    }
  }, [painBefore, session.session_id, session.exercises, token, coachLive]);

  useEffect(() => {
    if (phase !== "finished") return;
    const id = setTimeout(() => void save(null), 0);
    return () => clearTimeout(id);
  }, [phase, save]);

  const onStatus = useCallback((s: StageStatus) => setStage(s), []);

  // Refreshed every render so the coach acts on the current state.
  useEffect(() => {
    const moving = phase === "next" || phase === "tutorial" || phase === "exercise";
    coachTools.current = {
      show_tutorial: () => {
        if (!moving || !reference) return "There is no practice to show right now.";
        // Already on the first step: nothing changes on the page, so no prompt will follow.
        if (phase === "tutorial" && step === 0) return `The practice is already on its first step. Tell them what to do: ${reference.steps[0].cue}`;
        setStep(0);
        stepSeenSince.current = null;
        setPhase("tutorial");
        return "The practice is on screen again, from step 1. Say so in a few words. You will be prompted for what comes next.";
      },
      start_now: () => {
        if (phase === "ready") {
          if (painBefore === null) return "Ask how the knee feels from 0 to 10 first, and call record_pain with the answer.";
          begin();
          return painBefore >= SEVERE_PAIN ? "With pain that high the screen says not to exercise today, and has a button to tell the care team. Tell them to rest, tap that button, and contact their doctor." : "Started. You will be prompted for what comes next.";
        }
        if (phase === "next") startSet();
        else if (phase === "tutorial") setPhase("exercise");
        else return "Nothing is waiting to start.";
        return "Done. Say so in a few words. You will be prompted for what comes next.";
      },
      skip_exercise: () => {
        if (!moving) return "There is no exercise to skip right now.";
        skip();
        return "Skipped. Say so in a few words. You will be prompted for what comes next.";
      },
      stop_exercise: async ({ reason }) => {
        if (reason && !stopReason.current.includes(reason))
          stopReason.current = [stopReason.current, reason].filter(Boolean).join("\n").slice(0, 500);
        if (phase === "ready") {
          // Nothing to stop yet. Only a reported problem (a fall, swelling, a knee that gives way) blocks the exercises and alerts the care team.
          if (!reason || !reportsRedFlag(reason)) return "The exercises have not started yet, so there is nothing to stop. Ask what is wrong. If they report a fall, sudden swelling, a knee that gives way, chest pain or trouble breathing, call stop_exercise again with that as the reason.";
          begin(painBefore, true);
          const told = "The exercises will not start today. Tell them to rest and contact their doctor, or call 911 in an emergency.";
          if (!reason?.trim()) return `${told} Call escalate_profile with what they reported.`;
          try {
            if (!(await post(api("profile/escalate"), { reason, pain: painBefore ?? undefined })).ok) throw new Error();
          } catch {
            return `${told} The care team could not be alerted: call escalate_profile with what they reported.`;
          }
          did({ kind: "escalated", title: "Your care team has been alerted", detail: reason.trim() }, "stop_exercise");
          return `${told} The care team is alerted and the screen shows it.`;
        }
        if (!cameraOn) return "The exercises have already stopped.";
        stop();
        return "Stopped. The screen now asks for the pain number.";
      },
      record_pain: async ({ level }) => {
        if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 10) return "Pain must be a whole number from 0 to 10. Ask again.";
        if (phase === "ready") {
          choosePainBefore(level, true);
          did({ kind: "pain", title: `Pain before: ${level} out of 10`, detail: painWords(level) }, "record_pain", false);
          return level >= SEVERE_PAIN
            ? `${level} is selected on the screen. That is too much to exercise today: tell them kindly, then call start_now so the screen lets them tell their care team.`
            : `${level} is selected on the screen. Ask if they are ready to start. When they say yes, call start_now.`;
        }
        if (phase === "pain_after" || (cameraOn && level >= SEVERE_PAIN)) {
          if (cameraOn) stop();
          setPainAfter(level);
          if (!(await save(level))) return "Saving failed, so the care team has not been told. Ask them to tap Try again on the screen.";
          return level >= SEVERE_PAIN ? "Recorded, the exercises are stopped and the care team is told. Tell them to rest and contact their doctor, or call 911 in an emergency." : "Recorded. The session is saved.";
        }
        if (cameraOn) return "Noted. It is below 8, so they may continue if they feel able to.";
        if (phase !== "talk") return "The session is already saved.";
        const saved = await recordPainAfter(level);
        if (!saved) return "Recording the pain failed. Ask them to tap the number on the screen.";
        return saved.urgent
          ? `Recorded ${level} out of 10, and the screen shows it. This is severe${saved.red_flags.length ? ` (${saved.red_flags.join(", ")})` : ""}: add a note, then call escalate_profile.`
          : `Recorded ${level} out of 10, and the screen shows it.`;
      },
      open_profile_node: async ({ node }) => {
        if (!node) return "Pass the id of the node to open.";
        try {
          const res = await fetch(api(`profile?node=${encodeURIComponent(node)}`));
          if (!res.ok) return `There is no node "${node}". The nodes are listed under "The patient's profile".`;
          const n = (await res.json()) as ProfileNodeResponse;
          did({ kind: "read", title: `Coach looked at: ${n.title.toLowerCase()}`, detail: n.content.split("\n").slice(-3).join(" · ").slice(0, 160) }, "open_profile_node", phase === "talk");
          return `${n.title}\n${n.content}${n.links.length ? `\nYou can also open: ${n.links.map((l) => l.id).join(", ")}` : ""}`;
        } catch {
          return "The profile could not be read right now.";
        }
      },
      add_profile_note: async ({ text }) => {
        if (!text?.trim()) return "Pass the text of the note.";
        try {
          if (!(await post(api("profile/notes"), { text })).ok) return "The note could not be saved.";
        } catch {
          return "The note could not be saved.";
        }
        did({ kind: "note", title: "Note added to your profile", detail: text.trim() }, "add_profile_note");
        return "The note is saved and the screen shows it.";
      },
      escalate_profile: async ({ reason, pain }) => {
        if (!reason?.trim()) return "Pass the reason, in the patient's words.";
        try {
          if (!(await post(api("profile/escalate"), { reason, pain: pain ?? painAfter ?? undefined })).ok) return "The care team could not be alerted. Tell them to contact their doctor themselves.";
        } catch {
          return "The care team could not be alerted. Tell them to contact their doctor themselves.";
        }
        did({ kind: "escalated", title: "Your care team has been alerted", detail: reason.trim() }, "escalate_profile");
        return "The care team is alerted and the screen shows it. Tell them so, to rest and contact their doctor, and to call 911 in an emergency.";
      },
      end_session: () => {
        if (phase !== "talk") return phase === "done" ? "The session is already closed." : "The session is not finished yet.";
        setPhase("done");
        return "The session is closed. Say a short, warm goodbye.";
      },
    };
  });

  if (cameraOn) {
    const cameraProblem =
      stage === "denied"
        ? "The camera is blocked. Allow the camera for this page in your browser's address bar, then reload."
        : stage === "unavailable"
          ? "No camera was found on this device."
          : stage === "error"
            ? "Body tracking could not start. Reload the page to try again."
            : null;
    return (
      <PoseStage onFrame={onFrame} onStatus={onStatus} measured={measured}>
        <CoachPill status={coach.status} muted={coach.muted} onToggle={coach.toggleMute} className="absolute right-4 top-1/2 z-10 -translate-y-1/2 sm:right-6" />
        {cameraProblem ? (
          <Center>
            <div className="card max-w-xl p-8">
              <h1 className="text-[32px] leading-tight">We can&apos;t see you.</h1>
              <p className="mt-3 text-(--p-muted)">{cameraProblem}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <PrimaryButton onClick={() => window.location.reload()}>Reload</PrimaryButton>
                <SecondaryButton href={home}>Back to home</SecondaryButton>
              </div>
            </div>
          </Center>
        ) : stage === "starting" ? (
          <Banner>Getting the camera ready…</Banner>
        ) : phase === "check" ? (
          <>
            <Banner>{hint ?? "Good. I can see you."}</Banner>
            <BottomBar>
              <SecondaryButton onClick={() => upNext(0, 1, FIRST_SET_SECONDS)}>Continue anyway</SecondaryButton>
            </BottomBar>
          </>
        ) : phase === "next" && exercise ? (
          <>
            <div className="card absolute left-4 top-4 max-w-[60vw] px-6 py-4 sm:left-6 sm:top-6" aria-live="polite">
              <p className="serif text-[30px] leading-tight sm:text-[36px]">{exercise.name}</p>
              <p className="text-[18px] text-(--p-muted)">
                {set > 1 ? `Rest. Set ${set} of ${exercise.sets} is next` : `Exercise ${index + 1} of ${exercises.length}`}
              </p>
              {/* Without the voice coach nobody says how to set up, so it is written. */}
              {!coachLive && set === 1 && <p className="mt-2 max-w-md text-[18px]" data-testid="setup">{tracked ? withKnee(tracked.position, knee) : exercise.instructions}</p>}
            </div>
            <BottomBar>
              <span className="serif card flex size-[60px] items-center justify-center rounded-full text-[28px]" data-testid="countdown">{countdown}</span>
              <PrimaryButton onClick={startSet} icon={Play}>Start now</PrimaryButton>
            </BottomBar>
          </>
        ) : phase === "tutorial" && exercise && reference?.steps[step] ? (
          <>
            <div className="card absolute left-4 top-4 max-w-[60vw] px-6 py-4 sm:left-6 sm:top-6">
              <p className="serif text-[30px] leading-tight sm:text-[36px]">{exercise.name}</p>
              <p className="text-[18px] text-(--p-muted)" data-testid="step">Practice: step {step + 1} of {reference.steps.length}</p>
            </div>
            <div role="status" data-testid="banner" className="card absolute bottom-44 left-1/2 sm:bottom-28 w-max max-w-[92vw] -translate-x-1/2 px-8 py-4 text-center">
              <p className="serif text-[32px] leading-tight sm:text-[44px]">{reference.steps[step].name}</p>
              <p className="mt-1 text-[20px] text-(--p-muted)">{stage === "lost" ? "I can't see you clearly" : reference.steps[step].cue}</p>
            </div>
            <BottomBar>
              <SecondaryButton onClick={() => setPhase("exercise")}>
                <SkipForward size={22} weight="bold" aria-hidden className="mr-2" />
                Skip practice
              </SecondaryButton>
              <button type="button" onClick={stop} className={`press ${focus} inline-flex min-h-[60px] items-center justify-center gap-2 rounded-full bg-(--p-alert) px-8 text-[18px] font-semibold text-white shadow-(--p-shadow-sm)`}>
                <Hand size={22} weight="fill" aria-hidden />
                Stop, this hurts
              </button>
            </BottomBar>
          </>
        ) : exercise ? (
          <>
            <div className="card absolute left-4 top-4 max-w-[60vw] px-6 py-4 sm:left-6 sm:top-6">
              <p className="serif text-[30px] leading-tight sm:text-[36px]">{exercise.name}</p>
              <p className="text-[18px] text-(--p-muted)">
                {tracked ? `Set ${set} of ${exercise.sets}` : `${exercise.sets} sets of ${exercise.reps}`}
                {exercise.hold_seconds > 0 && `, hold ${exercise.hold_seconds} seconds`}
              </p>
            </div>
            {tracked ? (
              <>
                <div className="card absolute right-4 top-4 flex items-baseline gap-2 px-7 py-3 sm:right-6 sm:top-6" aria-live="polite">
                  <span className="serif text-[96px] leading-none sm:text-[128px]" data-testid="reps">{reps}</span>
                  <span className="text-[28px] text-(--p-muted)">of {exercise.reps}</span>
                </div>
                <Banner low>{stage === "lost" ? "I can't see you clearly" : (faultCue ?? withKnee(tracked.prompt[kneeState], knee))}</Banner>
              </>
            ) : (
              <Center>
                <div className="card w-full max-w-2xl p-8">
                  <p className="text-[22px]">{exercise.instructions}</p>
                  <p className="mt-3 text-(--p-muted)">The camera does not count this one yet. Tap Done when you have finished.</p>
                  <div className="mt-6">
                    <PrimaryButton onClick={markDone} icon={CheckCircle}>Done</PrimaryButton>
                  </div>
                </div>
              </Center>
            )}
            <BottomBar>
              <SecondaryButton onClick={skip}>
                <SkipForward size={22} weight="bold" aria-hidden className="mr-2" />
                Skip
              </SecondaryButton>
              <button type="button" onClick={stop} className={`press ${focus} inline-flex min-h-[60px] items-center justify-center gap-2 rounded-full bg-(--p-alert) px-8 text-[18px] font-semibold text-white shadow-(--p-shadow-sm)`}>
                <Hand size={22} weight="fill" aria-hidden />
                Stop, this hurts
              </button>
            </BottomBar>
          </>
        ) : null}
      </PoseStage>
    );
  }

  if (phase === "ready")
    return (
      <Page>
        <p className="text-[17px] text-(--p-muted)">About {session.session_minutes} minutes</p>
        <h1 className="mt-2 text-[44px] leading-[1.02] sm:text-[52px]">Ready, {session.member.first_name}?</h1>
        <section className="card mt-8 p-7 sm:p-9">
          <h2 className="text-[28px] leading-tight">Today&apos;s exercises</h2>
          <ol className="mt-5 flex flex-col gap-2">
            {exercises.map((e, i) => (
              <li key={e.exercise_id} className="flex min-h-[60px] items-center gap-4 rounded-[20px] bg-(--p-sunk) px-4 text-[19px] font-semibold">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-(--p-surface) text-[16px] shadow-(--p-shadow-sm)" aria-hidden>{i + 1}</span>
                <span className="flex-1">{e.name}</span>
                <span className="text-[16px] font-normal text-(--p-muted)">{e.sets} × {e.reps}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 flex items-center gap-2.5 text-[17px] text-(--p-muted)">
            <Armchair size={24} weight="duotone" aria-hidden className="shrink-0" />
            Put a sturdy chair about three big steps from the screen, where the camera can see all of you.
          </p>
        </section>
        <section className="card mt-6 p-7 sm:p-9">
          <PainPicker title="How does your knee feel right now?" value={painBefore} onChange={(n) => choosePainBefore(n, false)} />
          <div className="mt-7">
            <PrimaryButton onClick={() => begin()} disabled={painBefore === null} icon={Play}>Start</PrimaryButton>
          </div>
          <p className="mt-3 text-[16px] text-(--p-muted)">Your browser will ask to use the microphone and the camera. The video stays on this device.</p>
        </section>
      </Page>
    );

  if (phase === "pain_stop")
    return (
      <Page>
        <div className="card flex flex-col items-start gap-5 p-8 sm:p-10">
          <Buddy pain={painBefore} className="w-28" />
          <h1 className="text-[38px] leading-[1.1]">Let&apos;s not exercise today.</h1>
          <p className="text-(--p-muted)">Rest your knee today. We&apos;ll tell your care team how it feels, and someone will be in touch.</p>
          <EmergencyNote />
          <PrimaryButton onClick={() => save(painBefore)}>Tell my care team</PrimaryButton>
        </div>
      </Page>
    );

  if (phase === "pain_after")
    return (
      <Page>
        <section className="card p-7 sm:p-9">
          <PainPicker title="How does your knee feel now?" value={painAfter} onChange={setPainAfter} />
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <PrimaryButton onClick={() => save(painAfter)} disabled={painAfter === null}>Finish</PrimaryButton>
            <CoachPill status={coach.status} muted={coach.muted} onToggle={coach.toggleMute} />
          </div>
        </section>
      </Page>
    );

  if (phase === "saving" || phase === "finished") return <Page><p className="pt-16 text-[22px]" role="status">Saving your session…</p></Page>;

  if (phase === "save_failed")
    return (
      <Page>
        <div className="card flex flex-col items-start gap-5 p-8">
          <h1 className="text-[34px] leading-tight">Your session didn&apos;t save.</h1>
          <p className="text-(--p-muted)">Check your internet connection, then try again. Your results are still here.</p>
          <PrimaryButton onClick={() => save(painAfter)}>Try again</PrimaryButton>
        </div>
      </Page>
    );

  const escalated = activity.some((a) => a.kind === "escalated");
  const worst = escalated ? 10 : Math.max(painBefore ?? 0, painAfter ?? 0);

  if (phase === "talk")
    return (
      <Page>
        <section className="card flex flex-col items-start gap-5 p-7 sm:p-9" data-testid="talk">
          <div className="flex w-full flex-wrap items-center justify-between gap-4">
            <h1 className="text-[34px] leading-tight">{escalated ? "Your care team will hear about this." : "How are you feeling?"}</h1>
            <CoachPill status={coach.status} muted={coach.muted} onToggle={coach.toggleMute} />
          </div>
          <p className="text-(--p-muted)">Your exercises are saved. Tell your coach how you and your knee feel, or tap a number.</p>
          <ActivityCards items={activity} />
          {escalated && <EmergencyNote />}
          <div className="w-full">
            <PainPicker title="How does your knee feel now?" value={painAfter} onChange={(n) => void recordPainAfter(n).then((saved) => saved && event(`The patient tapped ${n} out of 10 for their pain now, and it is recorded${saved.urgent ? ". This is severe" : ""}. Carry on with "After the exercises" from there, without asking for the number again.`))} />
          </div>
          <PrimaryButton onClick={() => setPhase("done")}>Finish</PrimaryButton>
        </section>
      </Page>
    );

  return (
    <Page>
      <div className="card flex flex-col items-start gap-5 p-8 sm:p-10">
        <Buddy pain={worst >= SEVERE_PAIN ? 7 : 1} className="w-28" />
        <h1 className="text-[40px] leading-[1.1]">{worst >= SEVERE_PAIN ? "Your care team will hear about this." : `Well done, ${session.member.first_name}.`}</h1>
        <ul className="flex w-full flex-col gap-2" data-testid="summary">
          {summary.map((r, i) => (
            <li key={r.exercise_id} className="flex min-h-[56px] items-center justify-between gap-4 rounded-[20px] bg-(--p-sunk) px-4 text-[18px]">
              <span className="font-semibold">{exercises[i].name}</span>
              <span className="text-(--p-muted)">{r.reps_completed} of {r.reps_target}</span>
            </li>
          ))}
        </ul>
        <ActivityCards items={activity} />
        {worst >= SEVERE_PAIN && <EmergencyNote />}
        {/* A pain recorded in the talk is the session's check-in, so the portal has nothing left to ask. */}
        {worst >= SEVERE_PAIN || activity.some((x) => x.kind === "pain") ? (
          <PrimaryButton href={home}>Back to home</PrimaryButton>
        ) : (
          <PrimaryButton href={`${home}/checkin?session=${encodeURIComponent(session.session_id)}`}>Check in</PrimaryButton>
        )}
      </div>
    </Page>
  );
}

const ACTIVITY_ICON: Record<Activity["kind"], Icon> = { pain: Heartbeat, read: FolderOpen, note: NotePencil, escalated: Siren };

/** What the coach has done with the patient's profile, newest last. */
function ActivityCards({ items }: { items: Activity[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex w-full flex-col gap-2" aria-live="polite" data-testid="activity">
      {items.map((a) => {
        const I = ACTIVITY_ICON[a.kind];
        const alert = a.kind === "escalated";
        return (
          <li key={`${a.kind}:${a.title}`} data-kind={a.kind} className={`flex min-h-[56px] items-start gap-3 rounded-[20px] px-4 py-3 text-[18px] ${alert ? "bg-(--p-alert) text-white" : "bg-(--p-sunk)"}`}>
            <I size={26} weight="duotone" aria-hidden className="mt-0.5 shrink-0" />
            <span>
              <span className="font-semibold">{a.title}</span>
              {a.detail && <span className={`block text-[16px] ${alert ? "" : "text-(--p-muted)"}`}>{a.detail}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 flex items-center justify-center p-5">{children}</div>;
}

function Banner({ children, low }: { children: React.ReactNode; low?: boolean }) {
  return (
    <p role="status" data-testid="banner" className={`card serif absolute left-1/2 max-w-[92vw] -translate-x-1/2 px-8 py-4 text-center text-[32px] leading-tight sm:text-[44px] ${low ? "bottom-28" : "top-6"}`}>
      {children}
    </p>
  );
}

const COACH_LABEL: Record<CoachStatus, string> = {
  off: "",
  connecting: "Coach is joining…",
  speaking: "Coach is speaking",
  listening: "Coach is listening",
  failed: "Coach is not available. Use the buttons.",
};

/** Whether the voice coach is there, and a button to mute the microphone. */
function CoachPill({ status, muted, onToggle, className = "" }: { status: CoachStatus; muted: boolean; onToggle: () => void; className?: string }) {
  if (status === "off") return null;
  const live = status === "speaking" || status === "listening";
  return (
    <div data-testid="coach" className={`card flex items-center gap-3 py-2 pl-4 pr-2 text-[16px] ${className}`}>
      <span aria-hidden className={`size-3 rounded-full ${status === "speaking" ? "animate-pulse bg-(--p-focus)" : live ? "bg-(--p-lav)" : "bg-(--p-line)"}`} />
      <span role="status" className={live ? "" : "py-2 pr-2"}>{muted && live ? "Microphone is off" : COACH_LABEL[status]}</span>
      {live && (
        <button type="button" onClick={onToggle} aria-pressed={muted} aria-label={muted ? "Turn microphone on" : "Turn microphone off"} className={`press ${focus} flex size-11 items-center justify-center rounded-full bg-(--p-sunk)`}>
          {muted ? <MicrophoneSlash size={22} weight="fill" aria-hidden /> : <Microphone size={22} weight="fill" aria-hidden />}
        </button>
      )}
    </div>
  );
}

function BottomBar({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-x-0 bottom-5 flex flex-wrap items-center justify-center gap-3 px-4">{children}</div>;
}

function PainPicker({ title, value, onChange }: { title: string; value: number | null; onChange: (n: number) => void }) {
  return (
    <>
      <h2 className="text-[28px] leading-tight">{title}</h2>
      <p className="mt-1 text-(--p-muted)" aria-live="polite">
        {value === null ? "0 means no pain, 10 means the worst pain you can imagine." : `${painWords(value)}: ${value} out of 10`}
      </p>
      <div className="mt-5 grid grid-cols-6 gap-2 sm:grid-cols-11" role="radiogroup" aria-label="Pain from 0 to 10">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={`press ${focus} flex min-h-[56px] items-center justify-center rounded-[18px] text-[20px] font-semibold ${value === n ? "bg-(--p-primary) text-(--p-on-primary)" : "bg-(--p-sunk) hover:bg-(--p-lav-soft)"}`}
          >
            {n}
          </button>
        ))}
      </div>
    </>
  );
}
