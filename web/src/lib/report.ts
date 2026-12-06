// Outcome report: SPEC.md section 6.4. Numbers only; the suggestion is a fixed rule so it is
// predictable on stage. The provider makes the decision.
import { addDays } from "./clock";
import { currentPlan, findMember, memberState } from "./engine";
import { outcomeOf, painReadings } from "./rules";
import { planEndDate } from "./schedule";
import { today, type DB } from "./store";

const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function buildReport(db: DB, memberId: string) {
  const member = findMember(db, memberId);
  const plan = currentPlan(db, memberId);
  if (!plan?.start_date) return { member_id: memberId, ready: false as const, reason: "The program has not started." };
  const state = memberState(db, member, plan);
  const t = today(db);
  const end = planEndDate(plan);
  const asOf = t < end ? t : end;
  const due = state.sessions.filter((s) => s.scheduled_for < asOf);
  const done = due.filter((s) => s.status === "completed");
  const adherence = due.length ? done.length / due.length : null;

  const readings = painReadings(state);
  const firstWeekEnd = addDays(plan.start_date, 7);
  const lastWeekStart = addDays(asOf, -7);
  const painEnd = mean(readings.filter((r) => r.at.slice(0, 10) >= lastWeekStart).map((r) => r.pain));

  const flex = (from: string, to: string) =>
    mean(
      done
        .filter((s) => s.scheduled_for >= from && s.scheduled_for < to)
        .flatMap((s) => s.results!.exercises.map((e) => e.max_knee_flexion_deg).filter((x): x is number => x != null)),
    );
  const flexStart = flex(plan.start_date, firstWeekEnd);
  const flexEnd = flex(lastWeekStart, asOf);

  const painDrop = painEnd == null ? null : Math.round((member.baseline_pain - painEnd) * 10) / 10;
  const flexGain = flexStart == null || flexEnd == null ? null : Math.round(flexEnd - flexStart);

  const outcome = outcomeOf(adherence, painDrop);
  const suggestion = {
    low_adherence: `The trial was not a fair test: ${member.name.split(" ")[0]} did ${Math.round((adherence ?? 0) * 100)}% of sessions. Consider extending the program with a different schedule before deciding on surgery.`,
    improving: "Pain is down meaningfully with good adherence. Suggest continuing conservative care and reassessing in 3 months.",
    not_improving: "Little change in pain or knee bend despite good adherence. Suggest reassessing for knee replacement.",
  }[outcome];

  const weekly = Array.from({ length: plan.weeks }, (_, w) => {
    const from = addDays(plan.start_date, w * 7);
    const to = addDays(from, 7);
    const wDue = state.sessions.filter((s) => s.scheduled_for >= from && s.scheduled_for < to && s.scheduled_for < asOf);
    return {
      week: w + 1,
      sessions_done: wDue.filter((s) => s.status === "completed").length,
      sessions_due: wDue.length,
      pain: mean(readings.filter((r) => r.at.slice(0, 10) >= from && r.at.slice(0, 10) < to).map((r) => r.pain)),
      knee_flexion_deg: flex(from, to),
    };
  }).filter((w) => w.sessions_due > 0);

  return {
    member_id: memberId,
    ready: true as const,
    complete: plan.status === "completed",
    name: member.name,
    age: member.age,
    knee: member.knee,
    start_date: plan.start_date,
    end_date: end,
    weeks: plan.weeks,
    baseline: { pain: member.baseline_pain, knee_flexion_deg: flexStart },
    end: { pain: painEnd, knee_flexion_deg: flexEnd },
    change: { pain: painDrop, knee_flexion_deg: flexGain },
    adherence,
    sessions_done: done.length,
    sessions_due: due.length,
    outcome,
    suggestion,
    weekly,
    plan_changes: plan.history,
    calls: state.calls.filter((c) => c.status === "completed").map((c) => ({ at: c.created_at, summary: c.summary })),
  };
}
