// GET /api/calls/{id}: one call with the context the voice agent needs.
// PATCH /api/calls/{id} { status }: e.g. "in_progress" when dialing, "no_answer".
import type { NextRequest } from "next/server";
import { getDb, mutate } from "@/lib/data";
import { currentPlan, findMember, memberSummary, NotFound } from "@/lib/engine";
import { EXERCISES } from "@/lib/exercises";
import { body, handle, ok } from "@/lib/http";
import type { OutreachCall } from "@/lib/types";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/calls/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const call = db.calls.find((c) => c.id === id);
    if (!call) throw new NotFound(`call ${id} not found`);
    const member = findMember(db, call.member_id);
    const plan = currentPlan(db, member.id);
    const provider = db.providers.find((p) => p.id === member.provider_id);
    return ok({
      call,
      // Plain-language context for the agent's prompt (ElevenLabs dynamic variables).
      context: {
        first_name: member.name.split(" ")[0],
        phone: member.phone,
        provider_name: provider?.name ?? "your doctor",
        clinic_name: provider?.clinic ?? "the clinic",
        reason_for_call: call.trigger_detail,
        program_week: memberSummary(db, member).week,
        program_weeks: plan?.weeks,
        preferred_time: member.preferred_time,
        sessions_per_week: plan?.sessions_per_week,
        session_minutes: plan?.session_minutes,
        exercises: plan?.exercises.map((e) => `${EXERCISES[e.exercise_id].name} (id ${e.exercise_id}, level ${e.level})`).join("; "),
        baseline_pain: member.baseline_pain,
        latest_pain: memberSummary(db, member).last_pain,
        allowed_changes: plan
          ? `session time; ${plan.adjustment_limits.min_sessions_per_week} to 7 sessions a week; sessions as short as ${plan.adjustment_limits.min_session_minutes} minutes; one exercise level up or down; swapping an exercise for another from the library`
          : "none",
      },
    });
  });
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/calls/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { status } = await body<{ status: OutreachCall["status"] }>(req);
    const call = mutate((db) => {
      const c = db.calls.find((x) => x.id === id);
      if (!c) throw new NotFound(`call ${id} not found`);
      c.status = status;
      return c;
    });
    return ok({ call });
  });
}
