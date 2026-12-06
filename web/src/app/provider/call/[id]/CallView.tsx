"use client";
// A video visit with a newly enrolled member (demo). The doctor joins from the queue, the agent
// listens through live captions, and when the call ends it drafts the PT plan from the transcript.
// The doctor reviews the plan and enrolls the member from here.
// Live captions use the browser's speech recognition (Chrome); without it, or for a rehearsal,
// "Use sample conversation" plays a scripted one.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { APPROVED_EVENT } from "../../_lib/agent";
import { approvePlan, getMember, planFromCall } from "../../_lib/api";
import { SAMPLE_CONVERSATION, videoVisitOf } from "../../_lib/call";
import { useAsync } from "../../_lib/useAsync";
import { ErrorBox, exerciseName, kneeLabel, Loading } from "../../_components/ui";
import type { CarePlan } from "@/lib/types";

const Spark = () => <span className="text-violet-500">✦</span>;

type Phase = "live" | "drafting" | "review" | "enrolled";
interface Line {
  who?: string;
  text: string;
}

// What the agent needs to hear to draft a plan; ticked off as it comes up.
const LISTEN_FOR: { label: string; re: RegExp }[] = [
  { label: "Pain level", re: /\b(out of ten|\/10|pain|hurts?|ache)\b/i },
  { label: "What's hardest", re: /\b(stairs?|chair|sitting|walk(ing)?|getting up|kneel)/i },
  { label: "Goals", re: /\b(goal|want to|hike|hiking|grand|garden|golf|avoid surgery|travel)/i },
  { label: "Days a week", re: /\b(days?|weekdays?|weekends?|times a week|week)\b/i },
  { label: "Limits", re: /\b(can't|cannot|rough|counter|chair|floor|kneeling|balance)\b/i },
];

// ---------- live captions ----------

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;
const recognitionCtor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

function useCaptions(on: boolean, onLine: (text: string) => void) {
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState(() => typeof window === "undefined" || !!recognitionCtor());
  const onLineRef = useRef(onLine);
  useEffect(() => {
    onLineRef.current = onLine;
  }, [onLine]);

  useEffect(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || !on) return;
    let stopped = false;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (e) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (r.isFinal) {
          if (text) onLineRef.current(text);
        } else partial += ` ${text}`;
      }
      setInterim(partial.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopped = true;
        setError("The microphone is blocked, so there are no live captions. Allow it in the address bar, or use the sample conversation.");
      }
    };
    // Recognition ends on its own after a pause; keep it going while the call is live.
    rec.onend = () => {
      setInterim("");
      if (!stopped)
        try {
          rec.start();
        } catch {
          // already started
        }
    };
    try {
      rec.start();
    } catch {
      // already started
    }
    return () => {
      stopped = true;
      rec.onend = null;
      rec.stop();
      setInterim("");
    };
  }, [on]);

  return { interim, error, supported };
}

// Camera for the self-view and a level meter for the "speaking" ring. Off when the call ends.
function useMedia(on: boolean, camera: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const [level, setLevel] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.sqrt(sum / buf.length));
          raf = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
    };
  }, [on]);
  useEffect(() => {
    const s = video.current?.srcObject as MediaStream | null;
    s?.getVideoTracks().forEach((t) => (t.enabled = camera));
  }, [camera]);
  return { video, level, failed };
}

function useTimer(on: boolean) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

// ---------- the page ----------

export function CallView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: detail, error } = useAsync(() => getMember(id), `call|${id}`);
  const [phase, setPhase] = useState<Phase>("live");
  const [lines, setLines] = useState<Line[]>([]);
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [plan, setPlan] = useState<CarePlan | null>(null);
  const [heard, setHeard] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  const live = phase === "live";
  const addLine = useCallback((text: string) => setLines((l) => [...l, { text }]), []);
  const captions = useCaptions(live && !muted && !playing, addLine);
  const { video: selfView, level: micLevel, failed: camFailed } = useMedia(live, camera);
  const clock = useTimer(live);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [lines, captions.interim]);

  // The rehearsed conversation, a line at a time.
  useEffect(() => {
    if (!playing) return;
    let i = 0;
    const t = setInterval(() => {
      const l = SAMPLE_CONVERSATION[i++];
      if (!l) {
        setPlaying(false);
        return clearInterval(t);
      }
      setLines((x) => [...x, { who: l.who === "Jocelyn" ? first(detail?.member.name) : l.who, text: l.text }]);
    }, 900);
    return () => clearInterval(t);
  }, [playing, detail]);

  if (error) return <ErrorBox error={error} />;
  if (!detail) return <Loading label="Joining the call…" />;
  const m = detail.member;
  const name = m.name;
  const firstName = first(name);
  const visit = videoVisitOf(name);
  const transcript = lines.map((l) => (l.who ? `${l.who}: ${l.text}` : l.text)).join("\n");
  const heardSoFar = LISTEN_FOR.map((x) => ({ ...x, done: x.re.test(transcript) }));

  async function endCall() {
    setPhase("drafting");
    setFailure(null);
    if (!transcript.trim()) {
      setFailure("Nothing was captured on the call, so there's no transcript to draft from.");
      setPhase("live");
      return;
    }
    try {
      const out = await planFromCall(id, transcript);
      setPlan(out.plan);
      setHeard(out.heard);
      setPhase("review");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
      setPhase("live");
    }
  }

  async function enrollNow() {
    if (!plan) return;
    setBusy(true);
    setFailure(null);
    try {
      setPlan(await approvePlan(plan.id));
      window.dispatchEvent(new CustomEvent(APPROVED_EVENT, { detail: { patient: name, count: 1 } }));
      setPhase("enrolled");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // ---------- after the call ----------
  if (phase !== "live") {
    return (
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <p className="text-xs text-slate-500">Video visit · {visit?.time ?? "today"} · ended after {clock}</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight text-slate-900">
            {name} · Knee PT plan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {m.age} · {kneeLabel(m.knee)} · pain {m.baseline_pain}/10 at enrollment
          </p>
        </header>

        {phase === "drafting" && (
          <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-6">
            <p className="animate-pulse text-[15px] text-slate-800">
              <Spark /> Drafting {firstName}&apos;s plan from your conversation…
            </p>
            <p className="mt-2 text-sm text-slate-500">Picking exercises for what you heard: pain, what&apos;s hardest, goals and the week.</p>
          </div>
        )}

        {plan && (phase === "review" || phase === "enrolled") && (
          <div className="space-y-4">
            {heard.length > 0 && (
              <section className="rounded-xl border border-slate-200/80 p-5">
                <h2 className="text-xs font-medium uppercase tracking-wide text-slate-400">From your conversation</h2>
                <ul className="mt-2 space-y-1 text-[14px] text-slate-800">
                  {heard.map((h) => (
                    <li key={h} className="flex gap-2">
                      <span className="text-slate-300">“</span>
                      {h}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-xl border border-violet-100 bg-violet-50/40 p-5">
              <h2 className="text-xs font-medium uppercase tracking-wide text-slate-400">
                <Spark /> Drafted plan
              </h2>
              <p className="mt-2 text-[16px] font-medium leading-snug text-slate-900">{plan.summary}</p>
              <p className="mt-2 text-sm text-slate-600">
                {plan.weeks} weeks · {plan.sessions_per_week} sessions a week · {plan.session_minutes} min each
              </p>
              <table className="mt-4 w-full text-[13px]">
                <tbody className="divide-y divide-violet-100/80">
                  {plan.exercises.map((e) => (
                    <tr key={e.exercise_id}>
                      <td className="py-1.5 font-medium text-slate-800">{exerciseName(e.exercise_id)}</td>
                      <td className="py-1.5 text-slate-500">Level {e.level}</td>
                      <td className="py-1.5 text-right tabular-nums text-slate-600">
                        {e.sets} × {e.reps}
                        {e.hold_seconds ? `, hold ${e.hold_seconds}s` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 className="mt-4 text-xs font-medium uppercase tracking-wide text-slate-400">Goals</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-slate-700">
                {plan.goals.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {phase === "review" ? (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => void enrollNow()}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      {busy ? "Enrolling…" : `Enroll ${firstName}`}
                    </button>
                    <Link href="/provider" className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:border-slate-300">
                      Not now
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-slate-800">
                      ✓ {firstName} is enrolled. His first session link goes out by text tomorrow morning.
                    </p>
                    <button onClick={() => router.push("/provider")} className="ml-auto rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
                      Back to today
                    </button>
                  </>
                )}
              </div>
              {failure && <p className="mt-2 text-sm text-red-700">{failure}</p>}
            </section>

            <button onClick={() => setShowTranscript((x) => !x)} className="text-sm text-slate-500 hover:text-slate-900">
              {showTranscript ? "▾ Hide transcript" : `▸ Call transcript · ${lines.length} lines`}
            </button>
            {showTranscript && <Transcript lines={lines} />}
          </div>
        )}
      </div>
    );
  }

  // ---------- on the call ----------
  const speaking = !muted && micLevel > 0.04;
  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Video visit · {visit?.time ?? "today"}</p>
          <h1 className="text-xl font-medium tracking-tight text-slate-900">{name}</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs text-violet-700">
            <span className="size-1.5 animate-pulse rounded-full bg-violet-500" /> Agent listening
          </span>
          <span className="tabular-nums text-slate-500">{clock}</span>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_320px] gap-4">
        {/* the call */}
        <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl bg-slate-900">
          <div className="grid flex-1 place-items-center">
            <div className="text-center">
              <div
                className={`mx-auto grid size-28 place-items-center rounded-full bg-slate-700 text-3xl font-medium text-white transition-shadow ${speaking ? "shadow-[0_0_0_6px_rgba(139,92,246,0.55)]" : ""}`}
              >
                {initials(name)}
              </div>
              <p className="mt-4 text-sm text-white">{name}</p>
              <p className="text-xs text-slate-400">
                {m.age} · {kneeLabel(m.knee)}
              </p>
            </div>
          </div>
          {/* self view */}
          <div className="absolute bottom-20 right-4 h-28 w-44 overflow-hidden rounded-xl bg-slate-800 ring-1 ring-white/10">
            <video ref={selfView} autoPlay playsInline muted className={`h-full w-full -scale-x-100 object-cover ${camera && !camFailed ? "" : "invisible"}`} />
            {(!camera || camFailed) && <span className="absolute inset-0 grid place-items-center text-xs text-slate-400">Camera off</span>}
            <span className="absolute bottom-1.5 left-2 text-[11px] text-white/80">You</span>
          </div>
          {/* controls */}
          <div className="flex items-center justify-center gap-3 bg-slate-950/40 py-3">
            <CallButton on={!muted} onClick={() => setMuted((x) => !x)} label={muted ? "Unmute" : "Mute"} />
            <CallButton on={camera} onClick={() => setCamera((x) => !x)} label={camera ? "Camera off" : "Camera on"} />
            <button onClick={() => void endCall()} className="rounded-full bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-500">
              End call
            </button>
          </div>
        </div>

        {/* what the agent hears */}
        <aside className="flex min-h-0 flex-col rounded-2xl border border-slate-200/80">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-[13px] font-medium text-slate-900">
              <Spark /> Listening for
            </h2>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {heardSoFar.map((x) => (
                <li
                  key={x.label}
                  className={`rounded-md border px-2 py-0.5 text-xs ${x.done ? "border-violet-200 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-400"}`}
                >
                  {x.done ? "✓ " : ""}
                  {x.label}
                </li>
              ))}
            </ul>
          </div>
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {lines.length === 0 && !captions.interim ? (
              <p className="text-sm text-slate-400">
                {captions.supported ? "Live captions appear here as you talk." : "Live captions need Chrome. Use the sample conversation instead."}
              </p>
            ) : (
              <Transcript lines={lines} interim={captions.interim} bare />
            )}
          </div>
          <div className="border-t border-slate-100 px-4 py-2.5 text-xs">
            {captions.error && <p className="mb-1.5 text-red-700">{captions.error}</p>}
            {failure && <p className="mb-1.5 text-red-700">{failure}</p>}
            <button disabled={playing} onClick={() => setPlaying(true)} className="text-slate-400 hover:text-slate-800 disabled:opacity-50">
              {playing ? "Playing sample conversation…" : "Use sample conversation"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Transcript({ lines, interim, bare }: { lines: Line[]; interim?: string; bare?: boolean }) {
  return (
    <ul className={`space-y-2 text-[13px] leading-relaxed text-slate-700 ${bare ? "" : "rounded-xl border border-slate-200/80 p-4"}`}>
      {lines.map((l, n) => (
        <li key={n}>
          {l.who && <span className="mr-1.5 font-medium text-slate-900">{l.who}:</span>}
          {l.text}
        </li>
      ))}
      {interim && <li className="text-slate-400">{interim}</li>}
    </ul>
  );
}

function CallButton({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-sm ${on ? "bg-white/10 text-white hover:bg-white/20" : "bg-white text-slate-900 hover:bg-slate-100"}`}
    >
      {label}
    </button>
  );
}

const first = (name?: string) => (name ?? "").split(" ")[0];
const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
