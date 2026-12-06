// What the agent can do on the page, as a person would: move its pointer, click, type key by key, scroll.
// Input goes through user-event, which fires the same sequence of DOM events as real mouse and keyboard
// use, so the page's own handlers (React included) react as they would to a person.
import userEvent from "@testing-library/user-event";
import { hideCursor as removeCursor, moveCursorTo, pulseCursor } from "./cursor";
import { AGENT_UI_ATTR, elementByRef, nameOf, pageScroller, snapshot } from "./snapshot";

export type ToolParams = Record<string, unknown>;
export type AgentTools = Record<string, (params: ToolParams) => Promise<string>>;

/** Set while an action runs, so a page that reloads because of it can tell the agent on return. */
export const IN_FLIGHT_KEY = "ui-agent:in-flight";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// After `point`, the pointer stays on the element it shows until the user clicks somewhere or the agent acts again.
let pointing = false;
const stopPointing = () => {
  pointing = false;
  window.removeEventListener("pointerdown", onUserClick, true);
};
function onUserClick(e: Event) {
  if (!e.isTrusted) return;
  stopPointing();
  removeCursor();
}
export function hideCursor() {
  if (!pointing) removeCursor();
}

// Stopping the agent must also stop an action that is already on its way to its target.
let epoch = 0;
let running = 0;
/** Abandon the action in progress and any that are queued, before they touch the page. */
export function stopActions() {
  epoch++;
  stopPointing();
}
function assertNotStopped() {
  if (running !== epoch) throw new Error("the user stopped the agent.");
}

/** Wait until the page has stopped changing, so the agent reads the result of its action and not a spinner. */
async function settle(quietMs = 350, maxMs = 4000) {
  const start = performance.now();
  let last = start;
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target instanceof Element ? r.target : r.target.parentElement)?.closest(`[${AGENT_UI_ATTR}]`))) last = performance.now();
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  try {
    while (performance.now() - last < quietMs && performance.now() - start < maxMs) await sleep(60);
  } finally {
    observer.disconnect();
  }
}

/** A loading message on the page (e.g. "Reading the chart and drafting a next step…"), outside the agent's panel. */
function loading(): boolean {
  return [...document.querySelectorAll<HTMLElement>(".animate-pulse")].some((el) => !el.closest(`[${AGENT_UI_ATTR}]`) && el.textContent?.trim());
}

/** Wait for the page's loading messages to clear, so the agent reads the finished page and not a placeholder. */
async function untilLoaded(maxMs = 12_000) {
  const start = performance.now();
  if (!loading()) return;
  while (loading() && performance.now() - start < maxMs) await sleep(200);
  await settle();
}

function target(params: ToolParams): HTMLElement {
  const ref = Number(params.ref);
  const el = elementByRef(ref);
  if (!el) throw new Error(`Element [${params.ref}] is no longer on the page. Use the numbers from the latest page outline.`);
  if (el.closest(`[${AGENT_UI_ATTR}]`)) throw new Error("That element belongs to the agent panel.");
  return el;
}

async function pointAt(el: HTMLElement, at?: () => { x: number; y: number } | null) {
  const r = el.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) {
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    await sleep(450);
  }
  const box = el.getBoundingClientRect();
  // Aim inside the element, a little off-center, as a hand would.
  const point = at?.() ?? {
    x: box.left + Math.min(box.width / 2, 160) + (Math.random() - 0.5) * Math.min(8, box.width / 4),
    y: box.top + box.height / 2 + (Math.random() - 0.5) * Math.min(4, box.height / 4),
  };
  await moveCursorTo(point.x, point.y);
  await sleep(120);
  assertNotStopped();
}

type Field = HTMLInputElement | HTMLTextAreaElement;
const isField = (el: HTMLElement): el is Field => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Where on screen a character of a text field is, measured on a hidden copy of the field laid out the same way. */
function caretPoint(el: Field, index: number): { x: number; y: number } | null {
  const style = getComputedStyle(el);
  const copy = document.createElement("div");
  copy.setAttribute(AGENT_UI_ATTR, "measure");
  for (const prop of ["boxSizing", "width", "font", "letterSpacing", "lineHeight", "textTransform", "textIndent", "padding", "border", "tabSize", "wordSpacing"] as const) copy.style[prop] = style[prop];
  Object.assign(copy.style, { position: "fixed", left: "-9999px", top: "0", visibility: "hidden", overflow: "hidden", whiteSpace: el instanceof HTMLTextAreaElement ? "pre-wrap" : "pre", overflowWrap: "break-word" });
  copy.textContent = el.value.slice(0, index);
  const mark = document.createElement("span");
  mark.textContent = el.value.slice(index) || ".";
  copy.appendChild(mark);
  document.body.appendChild(copy);
  const box = el.getBoundingClientRect();
  const origin = copy.getBoundingClientRect();
  const at = mark.getBoundingClientRect();
  const lineHeight = Number.parseFloat(style.lineHeight) || at.height;
  copy.remove();
  const x = box.left + (at.left - origin.left) - el.scrollLeft;
  const y = box.top + (at.top - origin.top) - el.scrollTop + lineHeight / 2;
  return x < box.left || x > box.right || y < box.top || y > box.bottom ? null : { x, y };
}

/** The stretch of a rich text field's content that holds `phrase`. */
function rangeOf(el: HTMLElement, phrase: string): Range | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const i = node.textContent?.indexOf(phrase) ?? -1;
    if (i < 0) continue;
    const range = document.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + phrase.length);
    return range;
  }
  return null;
}

/**
 * Scripted key presses cannot make the browser submit a form: it only sees the submit event. So while `act`
 * runs, a form whose submit event nobody handled is submitted the way the browser would have.
 */
async function withFormSubmit(act: () => Promise<void>) {
  const onSubmit = (e: Event) => {
    const form = e.target;
    if (e.isTrusted || !(form instanceof HTMLFormElement)) return;
    setTimeout(() => {
      if (!e.defaultPrevented && form.isConnected) form.submit();
    }, 0);
  };
  window.addEventListener("submit", onSubmit, true);
  try {
    await act();
  } finally {
    window.removeEventListener("submit", onSubmit, true);
  }
}

function assertEnabled(el: HTMLElement) {
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") throw new Error(`${JSON.stringify(nameOf(el))} is disabled.`);
}

const label = (el: HTMLElement) => JSON.stringify(nameOf(el) || el.tagName.toLowerCase());
const here = () => location.pathname + location.search;
const done = async (what: string, from = here()) => {
  await settle();
  const moved = here() !== from ? ` This opened ${here()}, a different page: you are there now.` : "";
  return `${what}${moved}\n\nThe page now:\n${snapshot()}`;
};

// A link to another page of the app changes the address only once that page is ready, which can take
// longer than the page stays quiet. Wait for it, so the outline returned is of the page the click opened.
async function awaitLink(el: HTMLElement, from: string) {
  const link = el.closest<HTMLAnchorElement>("a[href]");
  if (!link || link.target === "_blank" || link.origin !== location.origin || link.pathname + link.search === from) return;
  for (let i = 0; i < 80 && here() === from; i++) await sleep(100);
}

export interface ToolHost {
  /** Client-side navigation, so the agent stays connected while the page changes. */
  navigate: (path: string) => void;
  /** Called with a short description when an action starts, for the panel's activity line. */
  onAction?: (text: string) => void;
}

export function createTools(host: ToolHost): AgentTools {
  const user = (delay = 0) => userEvent.setup({ delay, pointerEventsCheck: 0 });

  const tools: AgentTools = {
    async look() {
      await untilLoaded();
      return snapshot();
    },

    async click(params) {
      const el = target(params);
      assertEnabled(el);
      host.onAction?.(`Clicking ${label(el)}`);
      await pointAt(el);
      pulseCursor();
      const name = label(el);
      const from = here();
      await user().click(el);
      await awaitLink(el, from);
      return done(`Clicked ${name}.`, from);
    },

    async point(params) {
      const el = target(params);
      host.onAction?.(`Pointing at ${label(el)}`);
      await pointAt(el);
      pointing = true;
      window.addEventListener("pointerdown", onUserClick, true);
      return `The pointer is on ${label(el)}. Nothing was clicked.`;
    },

    async type(params) {
      const el = target(params);
      assertEnabled(el);
      const text = String(params.text ?? "");
      if (!isField(el) && !el.isContentEditable) throw new Error(`${label(el)} is not a text field.`);
      // Editing part of what is there: the phrase to retype, or the phrase to continue after.
      const replace = typeof params.replace_phrase === "string" && params.replace_phrase ? params.replace_phrase : null;
      const after = !replace && typeof params.after_phrase === "string" && params.after_phrase ? params.after_phrase : null;
      const phrase = replace ?? after;
      const content = isField(el) ? el.value : el.innerText;
      let range: Range | null = null;
      let start = -1;
      if (phrase) {
        if (isField(el)) start = el.value.indexOf(phrase);
        else range = rangeOf(el, phrase);
        if (start < 0 && !range) throw new Error(`${JSON.stringify(phrase)} is not in ${label(el)}, which contains ${JSON.stringify(content.slice(0, 600))}. Copy the phrase exactly, or leave the phrase out to replace the whole content.`);
      }
      host.onAction?.(`Typing in ${label(el)}`);
      const edge = (r: Range) => {
        const rects = r.getClientRects();
        const box = after ? rects[rects.length - 1] : rects[0];
        return box ? { x: after ? box.right : box.left + 2, y: box.top + box.height / 2 } : null;
      };
      // The pointer goes to the spot in the text where the edit happens.
      await pointAt(el, phrase ? () => (range ? edge(range) : caretPoint(el as Field, after ? start + phrase.length : start)) : undefined);
      pulseCursor();
      await user().click(el);
      await sleep(150);
      // A person types about 20 characters a second; long text goes faster so the wait stays short.
      const delay = Math.round(Math.min(45, Math.max(10, 6000 / Math.max(1, text.length))));
      // user-event reads { and [ as key names unless doubled.
      const keys = text.replace(/[{[]/g, "$&$&");
      if (phrase) {
        const from = after ? start + phrase.length : start;
        const to = start + phrase.length;
        if (range) {
          if (after) range.collapse(false);
          const selection = getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        } else (el as Field).setSelectionRange(from, to);
        // Leave the selection visible for a moment before it is typed over.
        await sleep(replace ? 450 : 150);
        if (range) await user(delay).keyboard(keys || "{Backspace}");
        else if (keys) await user(delay).type(el, keys, { skipClick: true, initialSelectionStart: from, initialSelectionEnd: to });
        else await user().keyboard("{Backspace}");
      } else {
        if (params.append !== true) {
          // Select what is there and delete it, as a person replacing a value would.
          await user().keyboard("{Control>}a{/Control}");
          await sleep(200);
          await user().keyboard("{Backspace}");
          if (isField(el) && el.value) await user().clear(el);
        } else if (isField(el)) {
          el.setSelectionRange(el.value.length, el.value.length);
        }
        await sleep(150);
        if (keys) await user(delay).type(el, keys, { skipClick: true });
      }
      if (params.press_enter === true) {
        await sleep(200);
        await withFormSubmit(() => user().keyboard("{Enter}"));
      }
      return done(`Typed into ${label(el)}${params.press_enter === true ? " and pressed Enter" : ""}. It now contains ${JSON.stringify((isField(el) ? el.value : el.innerText).slice(0, 600))}.`);
    },

    async press_key(params) {
      const key = String(params.key ?? "");
      if (!/^[A-Za-z0-9]+$/.test(key)) throw new Error("key must be a key name such as Enter, Escape, Tab, ArrowDown or Backspace.");
      host.onAction?.(`Pressing ${key}`);
      await withFormSubmit(() => user().keyboard(`{${key}}`));
      return done(`Pressed ${key}.`);
    },

    async select_option(params) {
      const el = target(params);
      assertEnabled(el);
      if (!(el instanceof HTMLSelectElement)) throw new Error(`${label(el)} is not a dropdown list. Click it instead.`);
      const wanted = String(params.option ?? "").trim().toLowerCase();
      const option = [...el.options].find((o) => o.text.trim().toLowerCase() === wanted) ?? [...el.options].find((o) => o.text.toLowerCase().includes(wanted));
      if (!option) throw new Error(`No option like ${JSON.stringify(params.option)}. Options: ${[...el.options].map((o) => o.text.trim()).join(", ")}`);
      host.onAction?.(`Choosing ${JSON.stringify(option.text.trim())}`);
      await pointAt(el);
      pulseCursor();
      await sleep(250);
      await user().selectOptions(el, option);
      return done(`Chose ${JSON.stringify(option.text.trim())} in ${label(el)}.`);
    },

    async scroll(params) {
      const direction = String(params.direction ?? "down");
      host.onAction?.(`Scrolling ${direction}`);
      const page = pageScroller();
      if (direction === "top") page.scrollTo({ top: 0, behavior: "smooth" });
      else if (direction === "bottom") page.scrollTo({ top: page.scrollHeight, behavior: "smooth" });
      else page.scrollBy({ top: (direction === "up" ? -1 : 1) * page.clientHeight * 0.8, behavior: "smooth" });
      await sleep(500);
      return done(`Scrolled ${direction}.`);
    },

    async navigate(params) {
      const url = new URL(String(params.path ?? ""), location.href);
      if (url.origin !== location.origin) throw new Error("Only pages of this site can be opened.");
      host.onAction?.(`Opening ${url.pathname}`);
      const before = location.href;
      host.navigate(url.pathname + url.search + url.hash);
      for (let i = 0; i < 40 && location.href === before && url.href !== before; i++) await sleep(100);
      return done(`Opened ${url.pathname}${url.search}.`);
    },
  };

  // One action at a time, and an error is an answer the agent can act on, not a dropped call.
  let queue: Promise<unknown> = Promise.resolve();
  return Object.fromEntries(
    Object.entries(tools).map(([name, run]) => [
      name,
      (params: ToolParams) => {
        const asked = epoch;
        const result = queue.then(async () => {
          try {
            running = asked;
            assertNotStopped();
            stopPointing();
            if (name !== "look") sessionStorage.setItem(IN_FLIGHT_KEY, name);
            return await run(params ?? {});
          } catch (e) {
            return `Could not do that: ${(e as Error).message}`;
          } finally {
            sessionStorage.removeItem(IN_FLIGHT_KEY);
          }
        });
        queue = result;
        return result;
      },
    ]),
  );
}

