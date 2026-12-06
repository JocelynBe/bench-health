// Turns a care plan into dated sessions.
import { addDays } from "./clock";
import type { CarePlan, Session } from "./types";

/** Day offsets within a week for n sessions, spread out: 7 → every day, 5 → 0,1,2,4,5, 3 → 0,2,4. */
export function weekOffsets(perWeek: number): number[] {
  const n = Math.max(1, Math.min(7, Math.round(perWeek)));
  return Array.from({ length: n }, (_, i) => Math.floor((i * 7) / n));
}

export function planEndDate(plan: Pick<CarePlan, "start_date" | "weeks">): string {
  return addDays(plan.start_date, plan.weeks * 7); // first day after the program
}

export function sessionDates(plan: Pick<CarePlan, "start_date" | "weeks" | "sessions_per_week">, fromDate?: string): string[] {
  const offsets = weekOffsets(plan.sessions_per_week);
  const dates: string[] = [];
  for (let w = 0; w < plan.weeks; w++)
    for (const o of offsets) {
      const d = addDays(plan.start_date, w * 7 + o);
      if (!fromDate || d >= fromDate) dates.push(d);
    }
  return dates;
}

export function sessionId(memberId: string, date: string): string {
  return `ses_${memberId.replace(/^mem_/, "")}_${date.replaceAll("-", "")}`;
}

export function makeSessions(plan: CarePlan, fromDate?: string): Session[] {
  return sessionDates(plan, fromDate).map((d) => ({
    id: sessionId(plan.member_id, d),
    member_id: plan.member_id,
    plan_id: plan.id,
    scheduled_for: d,
    status: "scheduled",
    results: null,
  }));
}

/**
 * After a cadence change: drop not-yet-done sessions from `fromDate` on and recreate them
 * with the plan's current cadence. Done or missed sessions are kept.
 */
export function reschedule(all: Session[], plan: CarePlan, fromDate: string): Session[] {
  const kept = all.filter(
    (s) => s.plan_id !== plan.id || s.scheduled_for < fromDate || s.status !== "scheduled",
  );
  const taken = new Set(kept.filter((s) => s.plan_id === plan.id).map((s) => s.scheduled_for));
  return [...kept, ...makeSessions(plan, fromDate).filter((s) => !taken.has(s.scheduled_for))];
}
