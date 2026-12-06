// Debug log of one video session: every component writes timestamped lines here, and they are
// sent to the app, which appends them to data/session-logs/{session id}_{time the page was opened}.log,
// one file per run. Nothing is written until the patient presses Start.
// Line format: "HH:MM:SS.mmm [component] message {data}".

export type LogComponent = "page" | "camera" | "pose" | "reps" | "fault" | "event" | "coach" | "tool" | "save";

const FLUSH_MS = 1000;
let url: string | null = null;
let buffer: string[] = [];
let open = false;
let timer: ReturnType<typeof setInterval> | null = null;

function flush(leaving = false) {
  if (!url || !open || !buffer.length) return;
  const payload = JSON.stringify({ lines: buffer });
  buffer = [];
  if (leaving && navigator.sendBeacon?.(url, new Blob([payload], { type: "application/json" }))) return;
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
}

/** Starts logging for this session. Lines written before this are dropped. */
export function startDebugLog(sessionId: string, token: string) {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const run = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  url = `/api/sessions/${encodeURIComponent(sessionId)}/log?t=${encodeURIComponent(token)}&run=${run}`;
  buffer = [];
  open = false;
  timer ??= setInterval(flush, FLUSH_MS);
  window.addEventListener("pagehide", () => flush(true));
  debugLog("page", `==== session page opened ${new Date().toISOString()}`, { session: sessionId, agent: navigator.userAgent });
}

/** From here on the lines are written to the file. */
export function openDebugLog() {
  open = true;
}

export function debugLog(component: LogComponent, message: string, data?: Record<string, unknown>) {
  if (!url) return;
  const d = new Date();
  const time = `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
  buffer.push(`${time} [${component}] ${message}${data ? ` ${JSON.stringify(data)}` : ""}`);
}
