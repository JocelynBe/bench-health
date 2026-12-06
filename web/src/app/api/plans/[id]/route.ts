// PATCH /api/plans/{id}: provider edits a plan (before or after starting). No limits apply to the
// provider; the voice agent's changes go through /api/calls/{id}/result instead.
import type { NextRequest } from "next/server";
import { mutate, now, today } from "@/lib/data";
import { NotFound } from "@/lib/engine";
import { EXERCISES } from "@/lib/exercises";
import { body, fail, handle, ok } from "@/lib/http";
import { reschedule } from "@/lib/schedule";
import { addDays } from "@/lib/clock";
import type { CarePlan } from "@/lib/types";

type Edit = Partial<Pick<CarePlan, "exercises" | "sessions_per_week" | "session_minutes" | "weeks" | "status" | "summary" | "goals">> & { reason?: string };

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const edit = await body<Edit>(req);
    if (edit.exercises?.some((e) => !(e.exercise_id in EXERCISES))) return fail("unknown exercise_id");
    const plan = mutate((db) => {
      const plan = db.plans.find((p) => p.id === id);
      if (!plan) throw new NotFound(`plan ${id} not found`);
      const { reason, ...fields } = edit;
      const changed = Object.keys(fields);
      Object.assign(plan, fields);
      if (plan.status === "active" && ("sessions_per_week" in fields || "weeks" in fields))
        db.sessions = reschedule(db.sessions, plan, addDays(today(db), 1));
      if (changed.length)
        plan.history.push({ at: now(db).toISOString(), by: "provider", change: `edited ${changed.join(", ")}`, reason: reason ?? "edited by the provider" });
      return plan;
    });
    return ok({ plan });
  });
}
