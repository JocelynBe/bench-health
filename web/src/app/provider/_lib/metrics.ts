// Numbers the provider views derive from a member's sessions and check-ins.
import type { Session } from "@/lib/types";
import type { MemberDetail } from "./api";

// What the metrics read: a member detail without the backend's summary.
export type ProgramData = Omit<MemberDetail, "summary" | "member_link">;

export interface PainPoint {
  date: string;
  pain: number;
}
export interface FlexionPoint {
  date: string;
  flexion: number;
}
export interface WeekPoint {
  week: string;
  done: number;
  missed: number;
  target: number;
}

const day = (iso: string) => iso.slice(0, 10);

// The demo clock's date, from the backend (or the mocks).
export const todayOf = (detail: ProgramData): string => detail.today;

// One pain reading per day: the session's after-pain, else before-pain, else a check-in.
export function painSeries(detail: ProgramData): PainPoint[] {
  const byDate = new Map<string, number>();
  for (const c of detail.checkins) byDate.set(day(c.at), c.pain);
  for (const s of detail.sessions) {
    const p = s.results?.pain_after ?? s.results?.pain_before;
    if (s.status === "completed" && p != null) byDate.set(s.scheduled_for, p);
  }
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, pain]) => ({ date, pain }));
}

export function sessionFlexion(s: Session): number | null {
  const vals = (s.results?.exercises ?? []).map((e) => e.max_knee_flexion_deg).filter((v): v is number => v != null);
  return vals.length ? Math.max(...vals) : null;
}

export function sessionExtension(s: Session): number | null {
  const vals = (s.results?.exercises ?? []).map((e) => e.min_knee_extension_deg).filter((v): v is number => v != null);
  return vals.length ? Math.min(...vals) : null;
}

export function flexionSeries(detail: ProgramData): FlexionPoint[] {
  return detail.sessions
    .filter((s) => s.status === "completed")
    .map((s) => ({ date: s.scheduled_for, flexion: sessionFlexion(s) }))
    .filter((p): p is FlexionPoint => p.flexion != null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function weeklySeries(detail: ProgramData): WeekPoint[] {
  const plan = detail.plan;
  if (!plan?.start_date) return [];
  const start = Date.parse(plan.start_date);
  const today = todayOf(detail);
  const weeks: WeekPoint[] = Array.from({ length: plan.weeks }, (_, i) => ({
    week: `W${i + 1}`,
    done: 0,
    missed: 0,
    target: plan.sessions_per_week,
  }));
  for (const s of detail.sessions) {
    const w = Math.floor((Date.parse(s.scheduled_for) - start) / (7 * 86400000));
    if (w < 0 || w >= weeks.length) continue;
    if (s.status === "completed") weeks[w].done++;
    else if (s.status === "missed" || (s.status === "scheduled" && s.scheduled_for < today)) weeks[w].missed++;
  }
  const currentWeek = Math.floor((Date.parse(today) - start) / (7 * 86400000));
  return weeks.slice(0, Math.max(1, Math.min(weeks.length, currentWeek + 1)));
}

export function avg(nums: number[]): number | null {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

export function firstAvg(nums: number[], n = 3) {
  return avg(nums.slice(0, n));
}
export function lastAvg(nums: number[], n = 3) {
  return avg(nums.slice(-n));
}

export function adherenceOf(detail: ProgramData): { done: number; due: number; rate: number | null } {
  const today = todayOf(detail);
  const due = detail.sessions.filter((s) => s.scheduled_for < today || s.status === "completed");
  const done = due.filter((s) => s.status === "completed").length;
  return { done, due: due.length, rate: due.length ? done / due.length : null };
}

export function programWeek(detail: ProgramData): number | null {
  const plan = detail.plan;
  if (!plan?.start_date || plan.status === "draft") return null;
  const d = Math.floor((Date.parse(todayOf(detail)) - Date.parse(plan.start_date)) / 86400000);
  return Math.max(1, Math.min(plan.weeks, Math.floor(d / 7) + 1));
}
