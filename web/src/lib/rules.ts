// Rules engine: SPEC.md section 6. Pure functions: they read state and return actions;
// engine.ts applies them. Keep this file free of storage so it is easy to test.
import { addDays, daysBetween } from "./clock";
import { EXERCISES } from "./exercises";
import { planEndDate } from "./schedule";
import type { Alert, CallTrigger, CarePlan, CheckIn, ExerciseId, Member, OutreachCall, ProposedChange, Session } from "./types";

export type Action =
  | { type: "start_call"; trigger: CallTrigger; detail: string }
  | { type: "alert"; severity: Alert["severity"]; alert_type: Alert["type"]; message: string; source: string }
  | { type: "set_level"; exercise_id: ExerciseId; level: number; reason: string }
  | { type: "complete_program" };

export interface MemberState {
  member: Member;
  plan: CarePlan;
  sessions: Session[]; // this member's sessions
  checkins: CheckIn[];
  calls: OutreachCall[];
  alerts: Alert[];
  today: string; // YYYY-MM-DD
}

export interface PainReading {
  id: string; // check-in or session id
  at: string;
  pain: number;
  note: string;
}

/** Days without another automatic call after one was made. */
export const CALL_COOLDOWN_DAYS = 2;
/** Only recent pain readings and notes can trigger anything. */
const RECENT_DAYS = 2;

const RED_FLAG_PATTERNS: [RegExp, string][] = [
  [/\bcalf\b.*\b(swell|swollen|pain|sore|tender|hurt)/i, "calf pain or swelling"],
  [/\b(swell|swollen|pain|sore|tender|hurt)\w*\b.*\bcalf\b/i, "calf pain or swelling"],
  [/\b(fell|fall|fallen)\b/i, "a fall"],
  [/\bfever\b/i, "fever"],
  [/\b(can'?t|cannot|unable to)\b.*\b(put|bear|stand|walk)\b/i, "cannot put weight on the leg"],
  [/\bknee\b.*\b(hot|warm|red)\b/i, "a hot or red knee"],
];

export function redFlagsIn(text: string): string[] {
  const found = RED_FLAG_PATTERNS.filter(([re]) => re.test(text)).map(([, label]) => label);
  return [...new Set(found)];
}

/** True when the text reports something the coach must escalate whatever the pain: the check-in red flags, plus a fall in other words, swelling, an unstable knee, chest pain and trouble breathing. */
export function reportsRedFlag(text: string): boolean {
  return redFlagsIn(text).length > 0 || /\b(swell|swollen|slipped|tripped|collapsed|landed on|(gave|giv\w+) (way|out)|buckl|unstable\b.*\bknee|knee\b.*\bunstable|chest|breath)/i.test(text);
}

export function painReadings(s: Pick<MemberState, "sessions" | "checkins">): PainReading[] {
  const fromSessions = s.sessions
    .filter((x) => x.status === "completed" && x.results?.pain_after != null)
    .map((x) => ({ id: x.id, at: x.results!.ended_at, pain: x.results!.pain_after!, note: x.results!.member_comments ?? "" }));
  // A check-in that follows a session carries that session's pain_after: count it once.
  const counted = new Set(s.sessions.filter((x) => x.results?.pain_after != null).map((x) => x.id));
  const fromCheckins = s.checkins.filter((c) => !(c.session_id && counted.has(c.session_id))).map((c) => ({ id: c.id, at: c.at, pain: c.pain, note: c.note }));
  return [...fromSessions, ...fromCheckins].sort((a, b) => a.at.localeCompare(b.at));
}

/** Past sessions only (before today), oldest first. */
function pastSessions(s: MemberState): Session[] {
  return s.sessions.filter((x) => x.scheduled_for < s.today).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
}

export function missedInARow(s: MemberState): number {
  let n = 0;
  for (const x of pastSessions(s).reverse()) {
    if (x.status === "completed") break;
    if (x.status === "missed") n++;
  }
  return n;
}

/** Share of sessions done in the 7 days before today, or null if fewer than 3 were scheduled. */
export function weeklyAdherence(s: MemberState): number | null {
  const from = addDays(s.today, -7);
  const window = pastSessions(s).filter((x) => x.scheduled_for >= from);
  if (window.length < 3) return null;
  return window.filter((x) => x.status === "completed").length / window.length;
}

function recentCall(s: MemberState): boolean {
  return s.calls.some((c) => daysBetween(c.created_at.slice(0, 10), s.today) < CALL_COOLDOWN_DAYS);
}

function alerted(s: MemberState, type: Alert["type"], source: string): boolean {
  return s.alerts.some((a) => a.type === type && a.source === source);
}

const isRecent = (s: MemberState, at: string) => daysBetween(at.slice(0, 10), s.today) <= RECENT_DAYS;

export function evaluate(s: MemberState): Action[] {
  const { plan, member } = s;
  if (plan.status !== "active") return [];

  if (s.today >= planEndDate(plan)) {
    return [
      { type: "complete_program" },
      {
        type: "alert",
        severity: "info",
        alert_type: "program_complete",
        message: `${member.name} finished the ${plan.weeks}-week program. The outcome report is ready.`,
        source: plan.id,
      },
    ];
  }

  const actions: Action[] = [];
  const readings = painReadings(s);
  const recent = readings.filter((r) => isRecent(s, r.at));

  // Red flags: urgent alert for the provider (the member is told to call their doctor in the portal or on the call).
  for (const r of recent) {
    const flags = redFlagsIn(r.note);
    if (flags.length && !alerted(s, "red_flag", r.id))
      actions.push({
        type: "alert",
        severity: "urgent",
        alert_type: "red_flag",
        message: `Reported ${flags.join(", ")}: "${r.note}"`,
        source: r.id,
      });
  }

  // Severe pain: alert the provider and call the member.
  const latest = recent.at(-1);
  let call: Extract<Action, { type: "start_call" }> | null = null;
  if (latest && latest.pain >= plan.thresholds.pain_alert) {
    if (!alerted(s, "pain", latest.id))
      actions.push({
        type: "alert",
        severity: "urgent", // SPEC 6.2: severe pain is an escalation
        alert_type: "pain",
        message: `Pain ${latest.pain}/10 (baseline ${member.baseline_pain}/10)${latest.note ? `: "${latest.note}"` : ""}`,
        source: latest.id,
      });
    call = { type: "start_call", trigger: "pain", detail: `reported pain of ${latest.pain} out of 10` };
  }

  // Rising pain: two readings in a row at or above the call threshold, or 3+ above baseline.
  const lastTwo = recent.slice(-2);
  const high = (p: number) => p >= plan.thresholds.pain_call || p >= member.baseline_pain + 3;
  if (!call && lastTwo.length === 2 && lastTwo.every((r) => high(r.pain)))
    call = { type: "start_call", trigger: "pain", detail: `pain has been ${lastTwo.map((r) => r.pain).join(" and ")} out of 10 recently` };

  // Missed sessions, then low adherence.
  const missed = missedInARow(s);
  if (!call && missed >= plan.thresholds.missed_in_a_row)
    call = { type: "start_call", trigger: "missed_sessions", detail: `missed the last ${missed} sessions` };
  const adherence = weeklyAdherence(s);
  if (!call && adherence !== null && adherence < plan.thresholds.min_weekly_adherence)
    call = {
      type: "start_call",
      trigger: "low_adherence",
      detail: `did ${Math.round(adherence * 100)}% of sessions in the last week`,
    };

  if (call && !recentCall(s)) actions.push(call);

  actions.push(...progression(s));
  return actions;
}

/** Move an exercise up after PROGRESS_AFTER good sessions at its level; down if it was stopped early twice in the last 3 tries. */
export const PROGRESS_AFTER = 7;

export function progression(s: MemberState): Action[] {
  const done = s.sessions
    .filter((x) => x.status === "completed" && x.results)
    .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
  const out: Action[] = [];
  for (const ex of s.plan.exercises) {
    const since = ex.level_since ?? s.plan.start_date;
    const tries = done
      .filter((x) => x.scheduled_for >= since)
      .map((x) => ({ session: x, r: x.results!.exercises.find((e) => e.exercise_id === ex.exercise_id) }))
      .filter((t) => t.r);
    const lastThree = tries.slice(-3);
    if (ex.level > 1 && lastThree.filter((t) => t.r!.stopped_early).length >= 2) {
      out.push({
        type: "set_level",
        exercise_id: ex.exercise_id,
        level: ex.level - 1,
        reason: `${EXERCISES[ex.exercise_id].name} was stopped early in 2 of the last 3 sessions`,
      });
      continue;
    }
    const good = tries.filter(
      (t) =>
        !t.r!.stopped_early &&
        t.r!.form_score >= 0.7 &&
        (t.session.results!.pain_after ?? 0) <= s.member.baseline_pain,
    );
    if (ex.level < 3 && good.length >= PROGRESS_AFTER)
      out.push({
        type: "set_level",
        exercise_id: ex.exercise_id,
        level: ex.level + 1,
        reason: `${good.length} sessions at level ${ex.level} with good form and pain at or below baseline`,
      });
  }
  return out;
}

// ---- Outcome rule for the report: SPEC 6.4 ----

/** Below this adherence the trial was not a fair test; a pain drop of this many points counts as improving. */
export const OUTCOME_RULE = { min_adherence: 0.7, min_pain_drop: 2 } as const;

export type Outcome = "improving" | "not_improving" | "low_adherence";

/** The one place the report's decision is made. The provider app's preview uses it too. */
export function outcomeOf(adherence: number | null, painDrop: number | null): Outcome {
  if (adherence !== null && adherence < OUTCOME_RULE.min_adherence) return "low_adherence";
  if (painDrop !== null && painDrop >= OUTCOME_RULE.min_pain_drop) return "improving";
  return "not_improving";
}

// ---- Plan changes proposed by the voice agent: SPEC 6.3 ----

export interface ChangeCheck {
  ok: boolean;
  note: string;
}

/** Fields the agent may propose: preferred_time, sessions_per_week, session_minutes, exercise_level:<id>, exercise_swap:<id>. */
export function checkChange(plan: CarePlan, change: ProposedChange): ChangeCheck {
  const lim = plan.adjustment_limits;
  const [field, target] = change.field.split(":") as [string, ExerciseId | undefined];
  const to = change.to;
  switch (field) {
    case "preferred_time":
      return typeof to === "string" && /^\d{2}:\d{2}$/.test(to)
        ? { ok: true, note: `session time moved to ${to}` }
        : { ok: false, note: "time must be HH:MM" };
    case "sessions_per_week":
      return typeof to === "number" && to >= lim.min_sessions_per_week && to <= 7
        ? { ok: true, note: `${to} sessions a week` }
        : { ok: false, note: `sessions a week must be between ${lim.min_sessions_per_week} and 7` };
    case "session_minutes":
      return typeof to === "number" && to >= lim.min_session_minutes && to <= plan.session_minutes
        ? { ok: true, note: `sessions shortened to ${to} minutes` }
        : { ok: false, note: `session length must be between ${lim.min_session_minutes} and ${plan.session_minutes} minutes` };
    case "exercise_level": {
      const ex = plan.exercises.find((e) => e.exercise_id === target);
      if (!ex) return { ok: false, note: `${target} is not in the plan` };
      return typeof to === "number" && to >= 1 && to <= 3 && Math.abs(to - ex.level) <= lim.max_level_change
        ? { ok: true, note: `${EXERCISES[ex.exercise_id].name} moved to level ${to}` }
        : { ok: false, note: `level can change by at most ${lim.max_level_change}` };
    }
    case "exercise_swap": {
      if (!plan.exercises.some((e) => e.exercise_id === target)) return { ok: false, note: `${target} is not in the plan` };
      return typeof to === "string" && to in EXERCISES && !plan.exercises.some((e) => e.exercise_id === to)
        ? { ok: true, note: `${EXERCISES[target!].name} swapped for ${EXERCISES[to as ExerciseId].name}` }
        : { ok: false, note: "can only swap for a library exercise not already in the plan" };
    }
    default:
      return { ok: false, note: `"${change.field}" needs the provider` };
  }
}
