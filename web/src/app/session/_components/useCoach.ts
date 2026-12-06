"use client";

// The voice coach: an ElevenLabs agent the patient talks with during the session.
// The page tells it what happens; it can act on the page through the tools it is given.
// If the voice cannot start or drops, the session carries on with the screen controls.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Conversation } from "@elevenlabs/client";
import { APP_EVENT } from "@/lib/session/coach-agent";
import { debugLog } from "@/lib/session/debug-log";
import { logCoachAction } from "@/lib/session/coach-activity";

/** After the coach uses a control it speaks about the result; an event in this window would cut that off, so it waits. */
const AFTER_TOOL_MS = 2500;
/** An event held after a control never waits longer than this. */
const MAX_HOLD_MS = 4000;

/** The controls that act on the screen, as the activity panel names them. The profile tools log themselves. */
const CONTROLS: Record<string, string> = {
  show_tutorial: "Coach showed the practice again",
  start_now: "Coach pressed Start",
  skip_exercise: "Coach skipped the exercise",
  stop_exercise: "Coach stopped the exercises",
  end_session: "Coach closed the session",
};

export type CoachStatus = "off" | "connecting" | "speaking" | "listening" | "failed";
export type CoachToolParams = { level?: number; reason?: string; node?: string; text?: string; pain?: number };
export type CoachTools = Record<string, (params: CoachToolParams) => string | Promise<string>>;

/** `tools` holds the page's current handlers, so the coach never acts on stale state. */
export function useCoach(token: string, tools: RefObject<CoachTools>) {
  const [status, setStatus] = useState<CoachStatus>("off");
  const [muted, setMuted] = useState(false);
  const conversation = useRef<Conversation | null>(null);
  const started = useRef(false);
  // An event makes the coach speak at once, cutting off what it was saying. Only its reply to a control is protected.
  const speaking = useRef(false);
  const pending = useRef<{ text: string; since: number } | null>(null);
  const lastToolAt = useRef(0);
  const connecting = useRef(false);
  // Each start and end gets a number, so a connection that arrives after it was ended or restarted is closed.
  const runs = useRef(0);

  const start = useCallback(async (variables: Record<string, string | number>) => {
    if (started.current) return;
    started.current = true;
    const run = ++runs.current;
    setStatus("connecting");
    connecting.current = true;
    // The connection to the voice service sometimes fails to open; one more try, with a new token, usually works.
    for (let attempt = 0; ; attempt++) try {
      const res = await fetch(`/api/coach/token?t=${encodeURIComponent(token)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`coach token: ${res.status}`);
      debugLog("coach", "token received, connecting");
      const { token: conversationToken } = (await res.json()) as { token: string };
      const { Conversation } = await import("@elevenlabs/client");
      const call = (name: string) => async (params: CoachToolParams) => {
        lastToolAt.current = performance.now();
        debugLog("tool", `coach calls ${name}`, params ?? {});
        if (CONTROLS[name]) logCoachAction({ kind: "control", title: CONTROLS[name], tool: name, detail: params?.reason });
        const result = (await tools.current[name]?.(params ?? {})) ?? "Not available right now.";
        lastToolAt.current = performance.now();
        console.debug(`coach tool ${name}(${JSON.stringify(params ?? {})}): ${result}`);
        debugLog("tool", `${name} replied: ${result}`);
        return result;
      };
      const c = await Conversation.startSession({
        conversationToken,
        connectionType: "webrtc",
        dynamicVariables: variables,
        clientTools: Object.fromEntries(["show_tutorial", "start_now", "skip_exercise", "stop_exercise", "record_pain", "open_profile_node", "add_profile_note", "escalate_profile", "end_session"].map((n) => [n, call(n)])),
        onModeChange: ({ mode }) => {
          speaking.current = mode === "speaking";
          debugLog("coach", mode === "speaking" ? "starts speaking" : "stops speaking, listening");
          setStatus(speaking.current ? "speaking" : "listening");
        },
        onDisconnect: () => {
          if (runs.current !== run) return;
          conversation.current = null;
          debugLog("coach", "disconnected");
          setStatus((s) => (s === "off" ? s : "failed"));
        },
        onError: (message) => {
          console.error("coach:", message);
          debugLog("coach", `error: ${message}`);
        },
        // The transcript, for debugging in the browser console.
        onMessage: ({ source, message }) => {
          console.debug(`coach ${source}: ${message}`);
          debugLog("coach", `${source === "ai" ? "coach said" : "heard (patient or page event)"}: ${message}`);
          if (source === "ai") logCoachAction({ kind: "said", title: message });
          else if (!message.startsWith(APP_EVENT) && message.trim() !== "...") logCoachAction({ kind: "heard", title: message });
        },
      });
      if (runs.current !== run) return void c.endSession();
      conversation.current = c;
      connecting.current = false;
      debugLog("coach", "connected", { conversation: c.getId() });
      setStatus("listening");
      return;
    } catch (e) {
      console.error("coach:", e);
      debugLog("coach", `failed to start: ${(e as Error).message}`);
      if (runs.current !== run) return;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        if (runs.current !== run) return;
        continue;
      }
      connecting.current = false;
      pending.current = null;
      // A later tap can try again, for example once the browser allows sound.
      started.current = false;
      setStatus("failed");
      return;
    }
  }, [token, tools]);

  const end = useCallback(() => {
    started.current = false;
    runs.current++;
    connecting.current = false;
    pending.current = null;
    setStatus("off");
    conversation.current?.endSession().catch(() => {});
    conversation.current = null;
  }, []);

  /** Background information. The coach does not answer it. */
  const tell = useCallback((text: string) => {
    debugLog("event", `background${conversation.current ? "" : " (coach not connected, dropped)"}: ${text}`);
    try {
      conversation.current?.sendContextualUpdate(text);
    } catch {}
  }, []);

  const send = useCallback((text: string) => {
    debugLog("event", `sent to coach${conversation.current ? "" : " (coach not connected, dropped)"}${speaking.current ? " (cuts off the coach)" : ""}: ${text}`);
    if (conversation.current) logCoachAction({ kind: "event", title: text });
    try {
      conversation.current?.sendUserMessage(`${APP_EVENT} ${text}`);
    } catch {}
  }, []);

  /**
   * A moment the coach should speak about. It is sent at once, so the coach reacts while it still matters.
   * The exceptions: while the coach is still connecting, and right after it used a control, it is held until the coach can take it,
   * and a newer moment replaces one still held, which the coach then gets as background only.
   */
  const event = useCallback(
    (text: string) => {
      const waiting = connecting.current && !conversation.current;
      if (!waiting && !pending.current && performance.now() - lastToolAt.current >= AFTER_TOOL_MS) return send(text);
      if (pending.current) tell(`(Already past, do not speak about it) ${pending.current.text}`);
      debugLog("event", `held until the coach ${waiting ? "is connected" : "has replied to its control"}: ${text}`);
      pending.current = { text, since: performance.now() };
    },
    [send, tell],
  );

  useEffect(() => {
    const id = setInterval(() => {
      const p = pending.current;
      const now = performance.now();
      if (!p || !conversation.current) return;
      const replying = speaking.current || now - lastToolAt.current < AFTER_TOOL_MS;
      if (replying && now - p.since < MAX_HOLD_MS) return;
      pending.current = null;
      send(p.text);
    }, 150);
    return () => clearInterval(id);
  }, [send]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      conversation.current?.setMicMuted(!m);
      return !m;
    });
  }, []);

  useEffect(() => end, [end]);

  return { status, muted, start, end, tell, event, toggleMute };
}
