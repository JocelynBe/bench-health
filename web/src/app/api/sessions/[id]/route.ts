// GET /api/sessions/{id}?t={token}: the session for the video experience. SPEC.md section 7.2.
import type { NextRequest } from "next/server";
import { preflight } from "@/lib/cors";
import { getDb } from "@/lib/data";
import { currentPlan, memberByToken, NotFound } from "@/lib/engine";
import { EXERCISES, instructionsFor } from "@/lib/exercises";
import { handle, ok, token } from "@/lib/http";
import type { SessionPayload } from "@/lib/types";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const member = memberByToken(db, token(req));
    const session = db.sessions.find((s) => s.id === id && s.member_id === member.id);
    if (!session) throw new NotFound(`session ${id} not found for this member`);
    const plan = db.plans.find((p) => p.id === session.plan_id) ?? currentPlan(db, member.id)!;
    const lastNotes = (exerciseId: string) =>
      db.sessions
        .filter((s) => s.member_id === member.id && s.results && s.scheduled_for < session.scheduled_for)
        .flatMap((s) => s.results!.exercises.filter((e) => e.exercise_id === exerciseId && e.notes))
        .at(-1)?.notes;
    const payload: SessionPayload = {
      session_id: session.id,
      member: { first_name: member.name.split(" ")[0], knee: member.knee },
      session_minutes: plan.session_minutes,
      exercises: plan.exercises.map((e) => ({
        exercise_id: e.exercise_id,
        name: EXERCISES[e.exercise_id].name,
        level: e.level,
        sets: e.sets,
        reps: e.reps,
        hold_seconds: e.hold_seconds,
        instructions: instructionsFor(e.exercise_id, e.level, member.knee),
        coaching_notes: lastNotes(e.exercise_id) ? `Last time: ${lastNotes(e.exercise_id)}` : "",
      })),
    };
    return ok({ ...payload, scheduled_for: session.scheduled_for, status: session.status });
  });
}

export const OPTIONS = preflight;
