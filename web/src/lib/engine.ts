// Applies rules and plan changes to the data. Every function takes the DB object and changes it
// in place; API routes wrap calls in mutate(). Nothing here talks to the network.
import { addDays, daysBetween } from "./clock";
import { EXERCISES } from "./exercises";
import { newId } from "./ids";
import { checkChange, evaluate, missedInARow, painReadings, weeklyAdherence, type Action, type MemberState } from "./rules";
import { makeSessions, planEndDate, reschedule } from "./schedule";
import { now, today, type DB } from "./store";
import type { Alert, CallTrigger, CarePlan, ExerciseId, Member, OutreachCall, PlanChange, ProposedChange } from "./types";

export class NotFound extends Error {}

export function findMember(db: DB, id: string): Member {
  const m = db.members.find((x) => x.id === id);
  if (!m) throw new NotFound(`member ${id} not found`);
  return m;
}

export function memberByToken(db: DB, token: string | null): Member {
  const m = token ? db.members.find((x) => x.access_token === token) : undefined;
  if (!m) throw new NotFound("unknown or missing link token");
  return m;
}

/** The member's current plan: the newest one. */
export function currentPlan(db: DB, memberId: string): CarePlan | undefined {
  return db.plans.filter((p) => p.member_id === memberId).at(-1);
}

export function memberState(db: DB, member: Member, plan: CarePlan, onDate?: string): MemberState {
  return {
    member,
    plan,
    sessions: db.sessions.filter((s) => s.member_id === member.id),
    checkins: db.checkins.filter((c) => c.member_id === member.id),
    calls: db.calls.filter((c) => c.member_id === member.id),
    alerts: db.alerts.filter((a) => a.member_id === member.id),
    today: onDate ?? today(db),
  };
}

export function addAlert(db: DB, a: Omit<Alert, "id" | "created_at" | "status">): Alert {
  const alert: Alert = { id: newId("alt"), created_at: now(db).toISOString(), status: "open", ...a };
  db.alerts.push(alert);
  return alert;
}

export function queueCall(db: DB, memberId: string, trigger: CallTrigger, detail: string): OutreachCall {
  const call: OutreachCall = {
    id: newId("call"),
    member_id: memberId,
    created_at: now(db).toISOString(),
    trigger,
    trigger_detail: detail,
    status: "queued",
    transcript: [],
    summary: "",
    reasons: [],
    pain: null,
    red_flags: [],
    proposed_changes: [],
    applied: false,
  };
  db.calls.push(call);
  return call;
}

function logChange(db: DB, plan: CarePlan, by: PlanChange["by"], change: string, reason: string) {
  plan.history.push({ at: now(db).toISOString(), by, change, reason });
}

function setLevel(db: DB, plan: CarePlan, id: ExerciseId, level: number, by: PlanChange["by"], reason: string) {
  const ex = plan.exercises.find((e) => e.exercise_id === id);
  if (!ex || ex.level === level) return;
  const from = ex.level;
  ex.level = level as 1 | 2 | 3;
  ex.level_since = today(db);
  logChange(db, plan, by, `${EXERCISES[id].name}: level ${from} → ${level}`, reason);
}

/** Sessions before today that were never done become "missed". */
export function markMissed(db: DB) {
  const t = today(db);
  for (const s of db.sessions)
    if ((s.status === "scheduled" || s.status === "in_progress") && s.scheduled_for < t) s.status = "missed";
}

function apply(db: DB, plan: CarePlan, action: Action): OutreachCall | null {
  switch (action.type) {
    case "complete_program":
      plan.status = "completed";
      logChange(db, plan, "progression_rules", "program completed", `${plan.weeks} weeks are over`);
      return null;
    case "alert":
      addAlert(db, { member_id: plan.member_id, severity: action.severity, type: action.alert_type, message: action.message, source: action.source });
      return null;
    case "set_level":
      setLevel(db, plan, action.exercise_id, action.level, "progression_rules", action.reason);
      return null;
    case "start_call":
      return queueCall(db, plan.member_id, action.trigger, action.detail);
  }
}

/** Run the rules for one member and apply what they return. Returns calls that were queued. */
export function evaluateMember(db: DB, memberId: string): OutreachCall[] {
  markMissed(db);
  const member = findMember(db, memberId);
  const plan = currentPlan(db, memberId);
  if (!plan) return [];
  const calls: OutreachCall[] = [];
  for (const action of evaluate(memberState(db, member, plan))) {
    const call = apply(db, plan, action);
    if (call) calls.push(call);
  }
  return calls;
}

export function evaluateAll(db: DB): OutreachCall[] {
  return db.members.flatMap((m) => evaluateMember(db, m.id));
}

export function approvePlan(db: DB, planId: string, providerId: string): CarePlan {
  const plan = db.plans.find((p) => p.id === planId);
  if (!plan) throw new NotFound(`plan ${planId} not found`);
  if (plan.status !== "draft") throw new Error(`plan is already ${plan.status}`);
  const t = today(db);
  plan.status = "active";
  plan.start_date = t;
  plan.approved_by = providerId;
  plan.approved_at = now(db).toISOString();
  for (const e of plan.exercises) e.level_since = t;
  db.sessions.push(...makeSessions(plan));
  logChange(db, plan, "provider", "program started", "approved by the provider");
  return plan;
}

/** Apply one change proposed by the voice agent, if it is within the plan's limits. */
export function applyAgentChange(db: DB, plan: CarePlan, change: ProposedChange, reason: string): { field: string; applied: boolean; note: string } {
  const check = checkChange(plan, change);
  if (!check.ok) return { field: change.field, applied: false, note: check.note };
  const [field, target] = change.field.split(":") as [string, ExerciseId | undefined];
  const member = findMember(db, plan.member_id);
  switch (field) {
    case "preferred_time":
      member.preferred_time = change.to as string;
      break;
    case "sessions_per_week":
      plan.sessions_per_week = change.to as number;
      db.sessions = reschedule(db.sessions, plan, addDays(today(db), 1));
      break;
    case "session_minutes":
      plan.session_minutes = change.to as number;
      break;
    case "exercise_level":
      setLevel(db, plan, target!, change.to as number, "outreach_agent", reason);
      return { field: change.field, applied: true, note: check.note };
    case "exercise_swap": {
      const ex = plan.exercises.find((e) => e.exercise_id === target)!;
      ex.exercise_id = change.to as ExerciseId;
      ex.level = 1;
      ex.level_since = today(db);
      break;
    }
  }
  logChange(db, plan, "outreach_agent", check.note, reason);
  return { field: change.field, applied: true, note: check.note };
}

export interface CallResultInput {
  status?: OutreachCall["status"];
  transcript?: OutreachCall["transcript"];
  summary: string;
  reasons: string[];
  pain: number | null;
  red_flags: string[];
  proposed_changes: ProposedChange[];
}

/** Save a finished call and act on it: SPEC 5.4 and 6.3. */
export function recordCallResult(db: DB, callId: string, input: CallResultInput): OutreachCall {
  const call = db.calls.find((c) => c.id === callId);
  if (!call) throw new NotFound(`call ${callId} not found`);
  Object.assign(call, {
    status: input.status ?? "completed",
    transcript: input.transcript ?? call.transcript,
    summary: input.summary,
    reasons: input.reasons,
    pain: input.pain,
    red_flags: input.red_flags,
    proposed_changes: input.proposed_changes,
  });
  const member = findMember(db, call.member_id);
  const plan = currentPlan(db, call.member_id);
  if (input.pain != null)
    db.checkins.push({ id: newId("chk"), member_id: member.id, at: now(db).toISOString(), pain: input.pain, note: `From call: ${input.summary}`, source: "call" });

  if (input.red_flags.length) {
    addAlert(db, { member_id: member.id, severity: "urgent", type: "red_flag", message: `On the check-in call: ${input.red_flags.join(", ")}. ${input.summary}`, source: call.id });
    call.change_results = input.proposed_changes.map((c) => ({ field: c.field, applied: false, note: "not applied: red flag reported" }));
    call.applied = false;
    return call;
  }
  if (plan && input.pain != null && input.pain >= plan.thresholds.pain_alert)
    addAlert(db, { member_id: member.id, severity: "urgent", type: "pain", message: `Pain ${input.pain}/10 on the check-in call. ${input.summary}`, source: call.id });

  const reason = `check-in call: ${input.summary}`;
  call.change_results =
    plan && plan.status === "active"
      ? input.proposed_changes.map((c) => applyAgentChange(db, plan, c, reason))
      : input.proposed_changes.map((c) => ({ field: c.field, applied: false, note: "no active plan" }));
  const refused = call.change_results.filter((r) => !r.applied);
  if (refused.length)
    addAlert(db, {
      member_id: member.id,
      severity: "attention",
      type: "change_needs_approval",
      message: `Asked for changes the assistant can't make: ${refused.map((r) => `${r.field} (${r.note})`).join("; ")}. ${input.summary}`,
      source: call.id,
    });
  call.applied = call.change_results.length > 0 && refused.length === 0;
  return call;
}

// ---- Summaries for the provider and member views ----

export type ProgramStatus = "draft" | "active" | "needs_attention" | "completed" | "stopped";

export function memberSummary(db: DB, member: Member) {
  const plan = currentPlan(db, member.id);
  const state = plan ? memberState(db, member, plan) : null;
  const t = today(db);
  const sessions = state?.sessions ?? [];
  const past = sessions.filter((s) => s.scheduled_for < t || s.status === "completed");
  const done = past.filter((s) => s.status === "completed").length;
  const readings = state ? painReadings(state) : [];
  const openAlerts = db.alerts.filter((a) => a.member_id === member.id && a.status === "open");
  const needsAttention = openAlerts.some((a) => a.severity !== "info");
  const status: ProgramStatus = !plan
    ? "draft"
    : plan.status === "active" && needsAttention
      ? "needs_attention"
      : plan.status;
  const lastPain = readings.at(-1)?.pain ?? null;
  const avg = (xs: { pain: number }[]) => xs.reduce((n, r) => n + r.pain, 0) / xs.length;
  const recentAvg = readings.length ? avg(readings.slice(-3)) : null;
  const earlierAvg = readings.length > 3 ? avg(readings.slice(-6, -3)) : member.baseline_pain;
  return {
    member_id: member.id,
    name: member.name,
    age: member.age,
    knee: member.knee,
    status,
    plan_id: plan?.id ?? null,
    week: plan?.start_date ? Math.min(plan.weeks, Math.floor(daysBetween(plan.start_date, t) / 7) + 1) : null,
    weeks: plan?.weeks ?? null,
    sessions_done: done,
    sessions_due: past.length,
    adherence: past.length ? done / past.length : null,
    weekly_adherence: state ? weeklyAdherence(state) : null,
    missed_in_a_row: state ? missedInARow(state) : 0,
    baseline_pain: member.baseline_pain,
    last_pain: lastPain,
    pain_trend: (recentAvg == null ? null : recentAvg >= earlierAvg + 1 ? "up" : recentAvg <= earlierAvg - 1 ? "down" : "flat") as "up" | "down" | "flat" | null,
    open_alerts: openAlerts.length,
    end_date: plan?.start_date ? planEndDate(plan) : null,
  };
}
