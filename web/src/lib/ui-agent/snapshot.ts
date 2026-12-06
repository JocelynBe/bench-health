// What the agent "sees": the open page as a short text outline. Visible text is listed in page order, and
// every element a person could act on gets a number the agent passes back to click or type.
// Nothing here knows about this app: it reads whatever is in the DOM.
import { computeAccessibleName } from "dom-accessibility-api";

/** Marks the agent's own UI (panel, cursor), which the agent neither sees nor acts on. */
export const AGENT_UI_ATTR = "data-ui-agent";

const MAX_CHARS = 9000;
const MAX_LINE = 240;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "IFRAME", "CANVAS", "VIDEO", "AUDIO"]);
const ROLES = new Set(["button", "link", "tab", "checkbox", "radio", "switch", "menuitem", "option", "combobox", "textbox", "searchbox", "slider", "spinbutton"]);
const INPUT_ROLES: Record<string, string> = {
  button: "button", submit: "button", reset: "button", checkbox: "checkbox", radio: "radio", range: "slider", number: "spinbutton", search: "searchbox",
};

const ids = new WeakMap<Element, number>();
const elements = new Map<number, WeakRef<Element>>();
let nextId = 1;

function refOf(el: Element): number {
  let id = ids.get(el);
  if (!id) {
    id = nextId++;
    ids.set(el, id);
    elements.set(id, new WeakRef(el));
  }
  return id;
}

/** The element behind a number from the outline, if it is still on the page. */
export function elementByRef(ref: number): HTMLElement | null {
  const el = elements.get(ref)?.deref();
  return el instanceof HTMLElement && el.isConnected ? el : null;
}

function roleOf(el: Element): string | null {
  const explicit = el.getAttribute("role");
  if (explicit && ROLES.has(explicit)) return explicit;
  switch (el.tagName) {
    case "A": return el.hasAttribute("href") ? "link" : null;
    case "BUTTON": case "SUMMARY": return "button";
    case "TEXTAREA": return "textbox";
    case "SELECT": return "combobox";
    case "INPUT": {
      const type = (el as HTMLInputElement).type;
      return type === "hidden" ? null : (INPUT_ROLES[type] ?? "textbox");
    }
  }
  if ((el as HTMLElement).isContentEditable && !(el.parentElement as HTMLElement | null)?.isContentEditable) return "textbox";
  return null;
}

function visible(el: Element): boolean {
  if (typeof el.checkVisibility === "function") return el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true });
  const s = getComputedStyle(el);
  return s.display !== "none" && s.visibility !== "hidden";
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const clip = (s: string, n = MAX_LINE) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function nameOf(el: Element): string {
  let name = "";
  try {
    name = clean(computeAccessibleName(el));
  } catch {}
  return clip(name || clean((el as HTMLInputElement).placeholder) || clean(el.getAttribute("title")) || clean((el as HTMLElement).innerText) || clean(el.getAttribute("name")), 120);
}

function describe(el: Element, role: string): string {
  const parts = [`[${refOf(el)}] ${role} ${JSON.stringify(nameOf(el))}`];
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) parts.push(el.checked ? "checked" : "unchecked");
    else if (el.type === "password") parts.push(el.value ? "value=(hidden)" : 'value=""');
    else if (role !== "button") parts.push(`value=${JSON.stringify(clip(el.value, 400))}`);
  } else if (el instanceof HTMLSelectElement) {
    parts.push(`selected=${JSON.stringify(clean(el.selectedOptions[0]?.text))}`);
    parts.push(`options=${JSON.stringify([...el.options].slice(0, 30).map((o) => clean(o.text)))}`);
  } else if (role === "textbox") {
    parts.push(`value=${JSON.stringify(clip(clean((el as HTMLElement).innerText), 400))}`);
  }
  for (const [attr, on, off] of [["aria-checked", "checked", "unchecked"], ["aria-selected", "selected", ""], ["aria-expanded", "expanded", "collapsed"], ["aria-pressed", "pressed", ""]]) {
    const v = el.getAttribute(attr);
    if (v === "true") parts.push(on);
    else if (v === "false" && off) parts.push(off);
  }
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") parts.push("disabled");
  return parts.join(" ");
}

function nearViewport(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > -innerHeight && r.top < innerHeight * 2;
}

function outline(root: Element, nearbyOnly: boolean): string[] {
  // First pass: which elements can be acted on, and which elements contain one.
  const roles = new Map<Element, string>();
  const containers = new Set<Element>();
  const mark = (el: Element, role: string) => {
    roles.set(el, role);
    for (let p = el.parentElement; p && !containers.has(p); p = p.parentElement) containers.add(p);
  };
  const scan = (el: Element, insideControl: boolean, parentCursor: string) => {
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute(AGENT_UI_ATTR) || el.getAttribute("aria-hidden") === "true" || !visible(el)) return;
    const role = roleOf(el);
    const cursor = getComputedStyle(el).cursor;
    if (role) mark(el, role);
    // A plain element with a click handler looks like any other in the DOM; the pointer cursor gives it away.
    else if (!insideControl && cursor === "pointer" && parentCursor !== "pointer" && el.tagName !== "LABEL") mark(el, "clickable");
    if (el.tagName === "SELECT" || el.tagName === "svg") return;
    for (const child of el.children) scan(child, insideControl || !!role, cursor);
  };
  scan(root, false, "");

  const lines: string[] = [];
  const push = (line: string) => {
    if (line && lines[lines.length - 1] !== line) lines.push(line);
  };
  const text = (s: string) => {
    const t = clean(s);
    if (t) push(`text ${JSON.stringify(clip(t))}`);
  };
  const walk = (el: Element) => {
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute(AGENT_UI_ATTR) || el.getAttribute("aria-hidden") === "true" || !visible(el)) return;
    if (nearbyOnly && !containers.has(el) && !nearViewport(el)) return;
    const role = roles.get(el);
    if (role) {
      if (!nearbyOnly || nearViewport(el)) push(describe(el, role));
      if (containers.has(el)) for (const child of el.children) walk(child);
      return;
    }
    if (el.tagName === "svg") return;
    if (el.tagName === "IMG") return push(`image ${JSON.stringify(clean((el as HTMLImageElement).alt))}`);
    if (!containers.has(el)) {
      if (/^H[1-6]$/.test(el.tagName)) return push(`heading ${JSON.stringify(clip(clean((el as HTMLElement).innerText)))}`);
      if (el.tagName === "TR") return text([...el.children].map((c) => clean((c as HTMLElement).innerText)).join(" | "));
      // A leaf block: its text reads as one line. Larger blocks are split along their children.
      if (!el.querySelector("p,div,li,tr,h1,h2,h3,h4,h5,h6,section,article,dt,dd,table,ul,ol")) return text((el as HTMLElement).innerText);
    }
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text(node.textContent ?? "");
      else if (node.nodeType === Node.ELEMENT_NODE) walk(node as Element);
    }
  };
  walk(root);
  return lines;
}

/** The page as the agent reads it. */
/** What scrolls the page's content: the window, or the largest scrolling region when the app scrolls inside a fixed frame. */
export function pageScroller(): Element {
  const root = document.scrollingElement ?? document.documentElement;
  if (root.scrollHeight - root.clientHeight > 40) return root;
  let best: Element = root;
  let bestArea = 0;
  for (const el of document.body.querySelectorAll("*")) {
    if (el.scrollHeight - el.clientHeight <= 40 || el.closest(`[${AGENT_UI_ATTR}]`)) continue;
    const overflow = getComputedStyle(el).overflowY;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    const area = el.clientWidth * el.clientHeight;
    if (area > bestArea) [best, bestArea] = [el, area];
  }
  return best;
}

export function snapshot(): string {
  const header = [`URL: ${location.pathname}${location.search}`, `Title: ${document.title}`];
  const scroller = pageScroller();
  const scrollable = scroller.scrollHeight - scroller.clientHeight;
  if (scrollable > 40) header.push(`Scrolled ${Math.round((scroller.scrollTop / scrollable) * 100)}% down the page`);
  let lines = outline(document.body, false);
  if (lines.join("\n").length > MAX_CHARS) {
    lines = outline(document.body, true);
    header.push("The page is long: only the part near the current scroll position is listed. Scroll to read the rest.");
  }
  let body = lines.join("\n");
  if (body.length > MAX_CHARS) body = `${body.slice(0, MAX_CHARS)}\n(cut off here; scroll down to read more)`;
  return `${header.join("\n")}\n\n${body || "(the page is empty)"}`;
}
