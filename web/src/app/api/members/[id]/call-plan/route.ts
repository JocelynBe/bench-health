// POST /api/members/{id}/call-plan { transcript }: after the provider's video visit with the member,
// Claude redrafts the member's care plan from what was said. The plan stays a draft until the
// provider enrolls (POST /api/plans/{id}/approve). Not in SPEC.md yet: a demo flow.
import type { NextRequest } from "next/server";
import { generatePlanFromCall } from "@/lib/careplan";
import { getDb, mutate, now } from "@/lib/data";
import { currentPlan, findMember } from "@/lib/engine";
import { body, fail, handle, ok } from "@/lib/http";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/members/[id]/call-plan">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { transcript } = await body<{ transcript?: string }>(req);
    if (!transcript?.trim()) return fail("transcript is required");
    const db = getDb();
    const member = findMember(db, id);
    const existing = currentPlan(db, id);
    if (existing && existing.status !== "draft") return fail("the member's plan has already started", 409);
    const { plan: drafted, heard } = await generatePlanFromCall(member, transcript, { weeks: existing?.weeks });
    const plan = mutate((db) => {
      const fields = {
        exercises: drafted.exercises,
        sessions_per_week: drafted.sessions_per_week,
        session_minutes: drafted.session_minutes,
        summary: drafted.summary,
        goals: drafted.goals,
        generated_by: drafted.generated_by,
      };
      const change = { at: now(db).toISOString(), by: "provider" as const, change: "drafted from the video visit", reason: heard.join("; ") || "video visit" };
      const plan = db.plans.find((p) => p.id === existing?.id);
      if (plan) {
        Object.assign(plan, fields);
        plan.history.push(change);
        return plan;
      }
      const fresh = { ...drafted, history: [change] };
      db.plans.push(fresh);
      return fresh;
    });
    return ok({ plan, heard });
  });
}
