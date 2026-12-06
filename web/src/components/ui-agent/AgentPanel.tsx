"use client";

// The agent panel at the right of the page: a chat with the on-page agent, typed or by voice.
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp, CaretRight, Microphone, Sparkle, Stop, Trash } from "@phosphor-icons/react";
import { AGENT_UI_ATTR } from "@/lib/ui-agent/snapshot";
import { useUiAgent } from "./useUiAgent";

const OPEN_KEY = "ui-agent:open";
const WIDTH_KEY = "ui-agent:width";
const DEFAULT_WIDTH = 427;
const MIN_WIDTH = 300;
// The page beside the panel keeps at least this much room.
const PAGE_MIN = 640;
const fit = (w: number) => Math.round(Math.max(MIN_WIDTH, Math.min(w, window.innerWidth - PAGE_MIN)));
const SUGGESTIONS = ["What needs me first today?", "Why this recommendation?", "Walk me through the next case"];

export function AgentPanel() {
  const agent = useUiAgent();
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [resizing, setResizing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const voice = agent.mode === "voice" && agent.status !== "off" && agent.status !== "failed";

  // On a video visit the agent must not talk over the call, or hear it: voice switches to typed chat
  // while the call page is open, and comes back afterwards if it was on.
  const onCall = usePathname()?.startsWith("/provider/call/") ?? false;
  const resumeVoice = useRef(false);
  const { setVoice } = agent;
  useEffect(() => {
    if (onCall && voice) {
      resumeVoice.current = true;
      void setVoice(false);
    } else if (!onCall && resumeVoice.current) {
      resumeVoice.current = false;
      void setVoice(true);
    }
  }, [onCall, voice, setVoice]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only in the browser
    if (sessionStorage.getItem(OPEN_KEY) === "0") setOpen(false);
    const wanted = () => Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_WIDTH;
    const refit = () => setWidth(fit(wanted()));
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, []);

  const resizeTo = (w: number) => {
    const next = fit(w);
    setWidth(next);
    localStorage.setItem(WIDTH_KEY, String(next));
  };

  // The box grows with what is typed, up to its max height.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, width, open]);
  const toggle = (next: boolean) => {
    setOpen(next);
    sessionStorage.setItem(OPEN_KEY, next ? "1" : "0");
  };

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [agent.messages, agent.working]);

  const submit = () => {
    if (!draft.trim()) return;
    void agent.send(draft);
    setDraft("");
  };

  const marker = { [AGENT_UI_ATTR]: "panel" };

  if (!open) {
    return (
      <button
        {...marker}
        type="button"
        onClick={() => toggle(true)}
        aria-label="Open the agent panel"
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-slate-800 print:hidden"
      >
        <Sparkle size={16} weight="fill" />
        Agent
      </button>
    );
  }

  const statusLine =
    agent.status === "connecting" ? "Connecting…"
    : agent.status === "failed" ? "Not connected"
    : onCall ? "Quiet during the video visit"
    : voice ? (agent.speaking ? "Speaking" : agent.working ? "Working…" : "Listening")
    : agent.working ? "Working…"
    : agent.status === "ready" ? "Ready"
    : "Talk or type to work through your day";

  return (
    <aside {...marker} style={{ width }} className="sticky top-0 flex h-screen shrink-0 flex-col border-l border-slate-200/70 bg-white text-[13px] print:hidden">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the agent panel"
        aria-valuenow={width}
        aria-valuemin={MIN_WIDTH}
        tabIndex={0}
        title="Drag to resize, double-click to reset"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setResizing(true);
        }}
        onPointerMove={(e) => resizing && resizeTo(window.innerWidth - e.clientX)}
        onPointerUp={() => setResizing(false)}
        onPointerCancel={() => setResizing(false)}
        onDoubleClick={() => resizeTo(DEFAULT_WIDTH)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resizeTo(width + 24);
          if (e.key === "ArrowRight") resizeTo(width - 24);
        }}
        className={`absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-[3px] after:w-0.5 after:transition-colors hover:after:bg-slate-300 focus-visible:after:bg-slate-400 ${resizing ? "after:bg-slate-400" : ""}`}
      />
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200/70 px-4">
        <Sparkle size={16} weight="fill" className="text-slate-900" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium leading-tight text-slate-900">Care agent</div>
          <div className="truncate text-[11px] leading-tight text-slate-500" aria-live="polite">{statusLine}</div>
        </div>
        {agent.messages.length > 0 && (
          <button type="button" onClick={agent.clear} aria-label="Clear the conversation" title="Clear the conversation" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <Trash size={15} />
          </button>
        )}
        <button type="button" onClick={() => toggle(false)} aria-label="Hide the agent panel" title="Hide" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <CaretRight size={15} />
        </button>
      </header>

      <div ref={list} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
        {agent.messages.length === 0 && (
          <div className="space-y-3 pt-6 text-slate-500">
            <p className="leading-relaxed">Talk a case through with me: ask what changed or why, then tell me what to do. I carry it out on the page, and you will see my pointer as I work.</p>
            <div className="space-y-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => void agent.send(s, !onCall)} className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-slate-700 hover:bg-slate-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {agent.messages.map((m, i) =>
          m.role === "action" ? (
            <div key={i} className="flex items-center gap-1.5 pl-1 text-[11px] text-slate-400">
              <span className="size-1 rounded-full bg-slate-300" />
              <span className="truncate">{m.text}</span>
            </div>
          ) : (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 leading-relaxed ${m.role === "user" ? "border border-slate-200 bg-white text-slate-700" : "bg-slate-100 text-slate-900"}`}>{m.text}</div>
            </div>
          ),
        )}
        {agent.working && (
          <div className="flex items-center gap-1 pl-1 pt-1" aria-label="The agent is working">
            {[0, 150, 300].map((d) => (
              <span key={d} className="size-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
            ))}
          </div>
        )}
        {agent.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">The agent could not connect: {agent.error}</p>}
      </div>

      <form
        className="shrink-0 border-t border-slate-200/70 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div
          className="cursor-text rounded-2xl border border-slate-200 bg-white px-3 pb-2 pt-2.5 shadow-sm focus-within:border-slate-400"
          onClick={(e) => e.target === e.currentTarget && input.current?.focus()}
        >
          <textarea
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={2}
            placeholder={voice ? "Listening. You can also type here" : "Ask, or say what to do"}
            aria-label="Message to the agent"
            className="block max-h-40 w-full resize-none bg-transparent text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void agent.setVoice(!voice)}
              disabled={onCall}
              aria-pressed={voice}
              aria-label={onCall ? "Voice is off during the video visit" : voice ? "Turn the microphone off" : "Talk to the agent"}
              title={onCall ? "Voice is off during the video visit" : voice ? "Turn the microphone off" : "Talk to the agent"}
              className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium disabled:opacity-40 ${voice ? "bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}
            >
              <Microphone size={15} weight={voice ? "fill" : "regular"} />
              {voice ? "Mic on" : "Talk"}
              {voice && <span className="size-1.5 animate-pulse rounded-full bg-red-500" />}
            </button>
            <span className="min-w-0 flex-1 truncate text-right text-[11px] text-slate-400">Enter to send</span>
            {agent.working ? (
              <button type="button" onClick={agent.stop} aria-label="Stop the agent" title="Stop" className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-900 text-white hover:bg-slate-700">
                <Stop size={13} weight="fill" />
              </button>
            ) : (
              <button type="submit" disabled={!draft.trim()} aria-label="Send" title="Send" className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-900 text-white hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400">
                <ArrowUp size={15} weight="bold" />
              </button>
            )}
          </div>
        </div>
      </form>
    </aside>
  );
}
