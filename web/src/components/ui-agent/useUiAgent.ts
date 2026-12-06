"use client";

// The conversation with the on-page agent: connects to ElevenLabs, hands the agent its page tools, and keeps
// the transcript. Typed chat and voice are two kinds of connection to the same agent; switching between them
// reconnects and gives the agent the conversation so far.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Conversation } from "@elevenlabs/client";
import { PAGE_NOTE, type UiAgentCredentials, type UiAgentMode } from "@/lib/ui-agent/agent";
import { createTools, hideCursor, IN_FLIGHT_KEY, stopActions } from "@/lib/ui-agent/tools";

export type UiAgentStatus = "off" | "connecting" | "ready" | "failed";
export interface UiAgentMessage {
  role: "user" | "agent" | "action";
  text: string;
}

const STORE_KEY = "ui-agent:conversation";
/** How much of the earlier conversation the agent is given when it reconnects. */
const HISTORY_CHARS = 4000;

interface Stored {
  messages: UiAgentMessage[];
  /** The agent was connected when the page went away, so it should come back with the page. */
  live: boolean;
  /** How it was connected, so it comes back the same way. */
  mode?: UiAgentMode;
}

function load(): Stored {
  try {
    return { messages: [], live: false, ...JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "{}") };
  } catch {
    return { messages: [], live: false };
  }
}

export function useUiAgent() {
  const router = useRouter();
  const [status, setStatus] = useState<UiAgentStatus>("off");
  const [mode, setMode] = useState<UiAgentMode>("text");
  const [messages, setMessages] = useState<UiAgentMessage[]>([]);
  const [working, setWorking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const conversation = useRef<Conversation | null>(null);
  const connecting = useRef<Promise<Conversation | null> | null>(null);
  /** Bumped whenever the connection is replaced or closed, so callbacks of an old one are ignored. */
  const generation = useRef(0);
  const transcript = useRef<UiAgentMessage[]>([]);
  const live = useRef(false);
  const liveMode = useRef<UiAgentMode>("text");
  /** The agent's reply while it is still being written: its place in the transcript. */
  const streaming = useRef<number | null>(null);

  const save = useCallback(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ messages: transcript.current.slice(-80), live: live.current, mode: liveMode.current } satisfies Stored));
    } catch {}
  }, []);

  const add = useCallback(
    (message: UiAgentMessage) => {
      const last = transcript.current[transcript.current.length - 1];
      // A typed message can come back from the server as the user's turn: show it once.
      if (last && last.role === message.role && last.text === message.text) return;
      transcript.current = [...transcript.current, message];
      setMessages(transcript.current);
      save();
    },
    [save],
  );

  const connect = useCallback(
    (wanted: UiAgentMode): Promise<Conversation | null> => {
      if (conversation.current) return Promise.resolve(conversation.current);
      if (connecting.current) return connecting.current;
      const mine = ++generation.current;
      const current = () => generation.current === mine;
      setStatus("connecting");
      setError(null);
      setMode(wanted);
      liveMode.current = wanted;
      const attempt = (async () => {
        try {
          const res = await fetch(`/api/ui-agent/token?mode=${wanted}`, { cache: "no-store" });
          const body = (await res.json()) as UiAgentCredentials & { error?: string };
          if (!res.ok) throw new Error(body.error ?? `agent credentials: ${res.status}`);
          const { Conversation } = await import("@elevenlabs/client");
          const tools = createTools({
            navigate: (path) => router.push(path),
            onAction: (text) => current() && add({ role: "action", text }),
          });
          const history = transcript.current.filter((m) => m.role !== "action");
          const c = await Conversation.startSession({
            ...(body.mode === "voice"
              ? { conversationToken: body.conversationToken, connectionType: "webrtc" as const }
              : { signedUrl: body.signedUrl, connectionType: "websocket" as const, textOnly: true, overrides: { conversation: { textOnly: true } } }),
            clientTools: Object.fromEntries(
              Object.entries(tools).map(([name, run]) => [
                name,
                async (params: Record<string, unknown>) => {
                  if (current()) setWorking(true);
                  const result = await run(params);
                  console.debug(`ui-agent ${name}(${JSON.stringify(params ?? {})}): ${result.split("\n")[0]}`);
                  return result;
                },
              ]),
            ),
            onAgentChatResponsePart: ({ text, type }) => {
              if (!current() || type === "stop" || !text) return;
              const at = streaming.current ?? transcript.current.length;
              streaming.current = at;
              const next = transcript.current.slice();
              next[at] = { role: "agent", text: (next[at]?.text ?? "") + text };
              transcript.current = next;
              setMessages(next);
            },
            onMessage: ({ source, message }) => {
              if (!current() || !message?.trim() || message.startsWith(PAGE_NOTE)) return;
              const at = streaming.current;
              if (source === "ai" && at !== null && transcript.current[at]?.role === "agent") {
                // The whole reply, already on screen piece by piece.
                streaming.current = null;
                transcript.current = transcript.current.map((m, i) => (i === at ? { role: "agent", text: message.trim() } : m));
                setMessages(transcript.current);
                save();
              } else add({ role: source === "user" ? "user" : "agent", text: message.trim() });
              if (source === "ai") {
                setWorking(false);
                hideCursor();
              } else setWorking(true);
            },
            onModeChange: ({ mode: m }) => current() && setSpeaking(m === "speaking"),
            onDisconnect: () => {
              if (!current()) return;
              conversation.current = null;
              live.current = false;
              save();
              setWorking(false);
              setSpeaking(false);
              hideCursor();
              setStatus("off");
            },
            onError: (message) => console.error("ui-agent:", message),
          });
          if (!current()) {
            c.endSession().catch(() => {});
            return null;
          }
          conversation.current = c;
          live.current = true;
          save();
          if (history.length) {
            const lines = history.map((m) => `${m.role === "user" ? "User" : "You"}: ${m.text}`).join("\n");
            c.sendContextualUpdate(`The conversation with this user so far, for context (most recent last):\n${lines.slice(-HISTORY_CHARS)}`);
          }
          setStatus("ready");
          return c;
        } catch (e) {
          console.error("ui-agent:", e);
          if (current()) {
            setError((e as Error).message);
            setStatus("failed");
            // Voice that could not start (microphone refused) must not block typed chat.
            setMode("text");
            liveMode.current = "text";
          }
          return null;
        } finally {
          if (current()) connecting.current = null;
        }
      })();
      connecting.current = attempt;
      return attempt;
    },
    [add, router, save],
  );

  const disconnect = useCallback(() => {
    generation.current++;
    streaming.current = null;
    stopActions();
    connecting.current = null;
    const c = conversation.current;
    conversation.current = null;
    live.current = false;
    save();
    c?.endSession().catch(() => {});
    setWorking(false);
    setSpeaking(false);
    hideCursor();
    setStatus("off");
  }, [save]);

  /** A typed message. Connects first if needed, in the current mode, or by voice when `voice` is set. */
  const send = useCallback(
    async (text: string, voice = false) => {
      const message = text.trim();
      if (!message) return;
      add({ role: "user", text: message });
      // Switching a typed chat to voice reconnects; the agent gets the conversation so far either way.
      if (voice && liveMode.current !== "voice") disconnect();
      setWorking(true);
      // If voice can't start (microphone refused), answer in text rather than drop the question.
      const c = (await connect(voice ? "voice" : mode)) ?? (voice ? await connect("text") : null);
      if (!c) return setWorking(false);
      try {
        c.sendUserMessage(message);
      } catch (e) {
        console.error("ui-agent:", e);
        setWorking(false);
      }
    },
    [add, connect, disconnect, mode],
  );

  /** Microphone on: talk to the agent and hear it. Off: typed chat only. */
  const setVoice = useCallback(
    async (on: boolean) => {
      disconnect();
      await connect(on ? "voice" : "text");
    },
    [connect, disconnect],
  );

  const clear = useCallback(() => {
    disconnect();
    transcript.current = [];
    setMessages([]);
    setError(null);
    save();
  }, [disconnect, save]);

  // After a full page load (a link or form outside the app's router), pick the conversation back up.
  useEffect(() => {
    const stored = load();
    transcript.current = stored.messages;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only in the browser
    setMessages(stored.messages);
    if (!stored.live) return;
    // Deferred so that a mount that is immediately undone (React's development double mount) connects once.
    const timer = setTimeout(() => {
      const interrupted = sessionStorage.getItem(IN_FLIGHT_KEY);
      sessionStorage.removeItem(IN_FLIGHT_KEY);
      const onCall = location.pathname.startsWith("/provider/call/"); // the agent stays quiet on a video visit
      void connect(stored.mode === "voice" && !onCall ? "voice" : "text").then((c) => {
        if (!c || !interrupted) return;
        setWorking(true);
        c.sendUserMessage(`${PAGE_NOTE} Your last action (${interrupted}) loaded a new page, ${location.pathname}${location.search}. Look at it, then carry on with what the user asked, or tell them the result if it is done.`);
      });
    }, 0);
    const gen = generation;
    // Leaving the page must not mark the conversation as ended: `live` stays as it was for the next load.
    return () => {
      clearTimeout(timer);
      gen.current++;
      connecting.current = null;
      conversation.current?.endSession().catch(() => {});
      conversation.current = null;
      hideCursor();
    };
  }, [connect]);

  return { status, mode, messages, working, speaking, error, send, setVoice, stop: disconnect, clear };
}
