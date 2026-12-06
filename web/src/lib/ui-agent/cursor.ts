// The agent's own mouse pointer: an overlay that glides to whatever the agent is about to use.
import { AGENT_UI_ATTR } from "./snapshot";

const ARROW = `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 2.5 18.5 9.6l-6.6 2.1-2.3 6.8L3 2.5Z" fill="#0f172a" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

let el: HTMLDivElement | null = null;
let pos = { x: 0, y: 0 };

function ensure(): HTMLDivElement {
  if (el?.isConnected) return el;
  el = document.createElement("div");
  el.setAttribute(AGENT_UI_ATTR, "cursor");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;opacity:0;transition:opacity .2s;filter:drop-shadow(0 1px 2px rgba(15,23,42,.35))";
  el.innerHTML = `${ARROW}<span style="position:absolute;left:16px;top:18px;padding:1px 6px;border-radius:6px;background:#0f172a;color:#fff;font:500 10px/14px system-ui,sans-serif;white-space:nowrap">Agent</span><span data-ring style="position:absolute;left:-9px;top:-9px;width:24px;height:24px;border-radius:9999px;border:2px solid #0f172a;opacity:0"></span>`;
  document.body.appendChild(el);
  // Start somewhere plausible: the right edge, where the panel is.
  pos = { x: innerWidth - 60, y: innerHeight * 0.6 };
  place(pos.x, pos.y);
  return el;
}

function place(x: number, y: number) {
  if (el) el.style.transform = `translate(${x}px,${y}px)`;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Glide the pointer to a point in the viewport, the way a hand moves a mouse: eased, on a slight arc. */
export function moveCursorTo(x: number, y: number): Promise<void> {
  const node = ensure();
  node.style.opacity = "1";
  const from = { ...pos };
  const dist = Math.hypot(x - from.x, y - from.y);
  if (dist < 2) return Promise.resolve();
  const duration = Math.min(900, Math.max(280, dist * 0.9));
  const bend = Math.min(40, dist * 0.12) * (x > from.x ? -1 : 1);
  const nx = -(y - from.y) / dist;
  const ny = (x - from.x) / dist;
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const k = easeInOut(t);
      const arc = Math.sin(Math.PI * k) * bend;
      pos = { x: from.x + (x - from.x) * k + nx * arc, y: from.y + (y - from.y) * k + ny * arc };
      place(pos.x, pos.y);
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

/** The small ring that shows a click. */
export function pulseCursor() {
  const ring = ensure().querySelector<HTMLElement>("[data-ring]");
  ring?.animate([{ opacity: 0.9, transform: "scale(.4)" }, { opacity: 0, transform: "scale(1.5)" }], { duration: 380, easing: "ease-out" });
}

export function hideCursor() {
  if (el) el.style.opacity = "0";
}
