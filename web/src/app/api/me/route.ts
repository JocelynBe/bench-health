// GET /api/me?t={token}: the member portal's home screen.
import { getDb, today } from "@/lib/data";
import { addDays } from "@/lib/clock";
import { preflight } from "@/lib/cors";
import { currentPlan, memberByToken } from "@/lib/engine";
import { handle, ok, token } from "@/lib/http";
import { painReadings } from "@/lib/rules";
import { planEndDate } from "@/lib/schedule";
import { EXERCISES } from "@/lib/exercises";
import type { MeResponse, MeSession } from "@/lib/api-types";

export async function GET(req: Request) {
  return handle(() => {
    const db = getDb();
    const member = memberByToken(db, token(req));
    const t = today(db);
    const plan = currentPlan(db, member.id);
    const sessions = db.sessions.filter((s) => s.member_id === member.id).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
    const todays = sessions.find((s) => s.scheduled_for === t) ?? null;
    const next = sessions.find((s) => s.scheduled_for > t && s.status === "scheduled") ?? null;
    const byDate = new Map(sessions.map((s) => [s.scheduled_for, s]));
    const week = Array.from({ length: 7 }, (_, i): MeResponse["week"][number] => {
      const d = addDays(t, i - 6);
      const s = byDate.get(d);
      return { date: d, status: s ? (s.status === "scheduled" && d < t ? "missed" : s.status) : "rest" };
    });
    let streak = 0;
    for (const s of [...sessions].reverse()) {
      if (s.scheduled_for > t) continue;
      if (s.scheduled_for === t && s.status !== "completed") continue; // today isn't over yet
      if (s.status !== "completed") break;
      streak++;
    }
    const done = sessions.filter((s) => s.status === "completed");
    const flex = done.flatMap((s) => s.results!.exercises.map((e) => e.max_knee_flexion_deg).filter((x): x is number => x != null));
    const readings = painReadings({ sessions, checkins: db.checkins.filter((c) => c.member_id === member.id) });
    const session = (s: typeof todays): MeSession | null => s && { id: s.id, date: s.scheduled_for, status: s.status, link: `/session/${s.id}?t=${member.access_token}`, checked_in: db.checkins.some((c) => c.session_id === s.id) };
    return ok({
      today: t,
      first_name: member.name.split(" ")[0],
      knee: member.knee,
      preferred_time: member.preferred_time,
      clinic_name: db.providers.find((p) => p.id === member.provider_id)?.clinic ?? "your clinic",
      program: plan ? {
        status: plan.status,
        week: plan.start_date ? Math.min(plan.weeks, Math.floor((new Date(t).getTime() - new Date(plan.start_date).getTime()) / (7 * 86_400_000)) + 1) : null,
        weeks: plan.weeks,
        end_date: plan.start_date ? planEndDate(plan) : null,
        session_minutes: plan.session_minutes,
        exercise_count: plan.exercises.length,
        exercises: plan.exercises.map((e) => ({ exercise_id: e.exercise_id, name: EXERCISES[e.exercise_id].name })),
      } : null,
      today_session: session(todays),
      next_session: session(next),
      week,
      streak,
      sessions_done: done.length,
      sessions_total: sessions.length,
      knee_bend: flex.length ? { first: flex[0], latest: flex.at(-1)!, gain: flex.at(-1)! - flex[0] } : null,
      pain: { baseline: member.baseline_pain, latest: readings.at(-1)?.pain ?? null },
    } satisfies MeResponse);
  });
}

export const OPTIONS = preflight;
