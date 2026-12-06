// Pre-visit briefs, client side: the chart context for an appointment, Claude's brief
// (POST /api/provider/agent/brief), and a brief built from the chart when Claude is unavailable.
import type { VisitBrief } from "@/lib/visit-brief";
import type { AlertWithMember } from "./api";
import { USE_MOCKS } from "./api";
import { chartContext } from "./agent";
import { loadChart } from "./chart";
import { CLINIC_INBOX, panelPatient, programInfo, type Appointment, type ChartPatient } from "./ehr";
import type { MemberDetail } from "./api";

export type { VisitBrief };

export interface PreparedBrief extends VisitBrief {
  source: "claude" | "chart";
  patient: ChartPatient;
  program: MemberDetail | null;
  knee_eligible: boolean; // knee OA in the chart, not in the knee PT trial yet
}

// The patient's open inbox items, as one line each.
function openItems(patientId: string, alerts: AlertWithMember[], closed: Set<string>): string[] {
  const clinic = CLINIC_INBOX.filter((i) => i.patient_id === patientId && !closed.has(i.id)).map((i) => `${i.program ?? i.kind} (${i.when}) — ${i.text}`);
  const pt = alerts.filter((a) => a.member_id === patientId && a.status === "open" && !closed.has(a.id)).map((a) => `Knee PT alert — ${a.message}`);
  return [...pt, ...clinic];
}

const short = (s: string) => s.replace(/^(Essential |Primary )/, "").replace(/ without complications$/, "");

const itemText = (i: string) => i.split(" — ").slice(1).join(" — ") || i;

// Built from the chart alone: the fallback when Claude is offline.
function chartBrief(a: Appointment, p: ChartPatient, program: MemberDetail | null, items: string[], kneeEligible: boolean): VisitBrief {
  const last = p.encounters.find((e) => e.type !== "Imaging result") ?? p.encounters[0];
  const attention = p.programs.filter((e) => e.status === "needs_attention" && e.alert);
  const abnormal = p.labs.filter((l) => l.flag).slice(0, 2);
  const ptAlert = program?.alerts.find((x) => x.status === "open" && x.severity !== "info");
  const headline =
    ptAlert?.message ??
    attention[0]?.alert ??
    (kneeEligible ? `${a.reason}. Eligible for the Knee PT trial before a knee replacement.` : (items[0] && itemText(items[0])) ?? `${a.type}: ${a.reason}.`);
  return {
    headline,
    since_last: [
      ...(last ? [`Last seen ${last.date} (${last.reason}): ${last.note.split(". ")[0]}.`] : []),
      ...abnormal.map((l) => `${l.name} ${l.value}${l.unit ? ` ${l.unit}` : ""} (${l.flag}) ${l.date}`),
      ...attention.map((e) => `${programInfo(e.program)?.short}: ${e.alert}`),
    ].slice(0, 3),
    agenda: [a.reason, ...items.slice(0, 2).map((i) => `Review: ${itemText(i)}`), ...(kneeEligible ? ["Offer the 6-week home Knee PT trial"] : [])].slice(0, 4),
    watch_outs: [
      ...p.flags.filter((f) => /hearing|interpreter|dementia|vision|fall|POLST|proxy/i.test(f)),
      ...(p.allergies.some((x) => !/no known/i.test(x)) ? [`Allergies: ${p.allergies.join(", ")}`] : []),
    ].slice(0, 3),
    ready_to_sign: kneeEligible ? [{ type: "referral", text: `Enroll in the Knee PT trial (${p.knee} knee, pain ${p.knee_pain ?? "—"}/10).` }] : [],
    facts: p.problems.slice(0, 4).map((x) => short(x.name)),
  };
}

// At most 3 briefs at a time, in schedule order, so the next patient's brief comes first and the
// inbox's drafts aren't starved.
let running = 0;
const waiting: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function askClaude(a: Appointment, chart: string, items: string[]): Promise<VisitBrief> {
  return limited(() => askClaudeNow(a, chart, items));
}

async function askClaudeNow(a: Appointment, chart: string, items: string[]): Promise<VisitBrief> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch("/api/provider/agent/brief", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: `${a.patient_id}|${a.time}`, appointment: { time: a.time, type: a.type, reason: a.reason, patient: a.name }, chart, open_items: items }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`agent unavailable (${res.status})`);
    return ((await res.json()) as { brief: VisitBrief }).brief;
  } finally {
    clearTimeout(timer);
  }
}

export async function prepareBrief(a: Appointment, alerts: AlertWithMember[], closed: Set<string>): Promise<PreparedBrief> {
  const clinic = panelPatient(a.patient_id);
  const { patient, program } = clinic ? await loadChart(clinic.id) : await loadChart(a.patient_id);
  const kneeEligible = !!patient.knee && !program?.plan;
  const items = openItems(a.patient_id, alerts, closed);
  const base = { patient, program, knee_eligible: kneeEligible };
  if (!USE_MOCKS) {
    try {
      const chart = `${chartContext(patient, program)}${kneeEligible ? "\nNot enrolled in the knee PT trial yet." : ""}`;
      return { ...(await askClaude(a, chart, items)), source: "claude", ...base };
    } catch {
      // fall through to the chart brief
    }
  }
  return { ...chartBrief(a, patient, program, items, kneeEligible), source: "chart", ...base };
}

// One brief per appointment per page load, shared by the schedule and the chart.
const briefs = new Map<string, Promise<PreparedBrief>>();
export function cachedBrief(a: Appointment, alerts: AlertWithMember[], closed: Set<string>): Promise<PreparedBrief> {
  const key = `${a.patient_id}|${a.time}`;
  let p = briefs.get(key);
  if (!p) {
    p = prepareBrief(a, alerts, closed);
    p.catch(() => briefs.delete(key));
    briefs.set(key, p);
  }
  return p;
}

// Orders the doctor queued from a brief, to sign during the visit; kept in this browser.
const QUEUE_KEY = "provider.visitQueue";
export type Queued = Record<string, { type: string; text: string }[]>;
export function queued(): Queued {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "{}") as Queued;
  } catch {
    return {};
  }
}
export function queueOrders(patientId: string, orders: { type: string; text: string }[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify({ ...queued(), [patientId]: orders }));
  window.dispatchEvent(new Event("visit-queue"));
}
export function subscribeQueue(cb: () => void) {
  window.addEventListener("visit-queue", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("visit-queue", cb);
    window.removeEventListener("storage", cb);
  };
}
export const queueSnapshot = () => localStorage.getItem(QUEUE_KEY) ?? "{}";
