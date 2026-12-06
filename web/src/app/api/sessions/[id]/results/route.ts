// POST /api/sessions/{id}/results?t={token}: results from the video experience. SPEC.md section 7.2.
// Saves them, then runs the rules (progressions, pain alerts, calls).
import type { NextRequest } from "next/server";
import { preflight } from "@/lib/cors";
import { getDb, mutate } from "@/lib/data";
import { evaluateMember, memberByToken, NotFound } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import type { SessionResults } from "@/lib/types";

function problems(b: Partial<SessionResults>): string[] {
  const out: string[] = [];
  if (typeof b.started_at !== "string") out.push("started_at must be an ISO time string");
  if (typeof b.ended_at !== "string") out.push("ended_at must be an ISO time string");
  if (!Array.isArray(b.exercises)) out.push("exercises must be an array");
  else
    b.exercises.forEach((e, i) => {
      if (typeof e?.exercise_id !== "string") out.push(`exercises[${i}].exercise_id is missing`);
      if (typeof e?.reps_completed !== "number") out.push(`exercises[${i}].reps_completed must be a number`);
    });
  return out;
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/results">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const results = await body<Partial<SessionResults>>(req);
    const errors = problems(results);
    if (errors.length) return fail("invalid results", 400, { errors });
    const t = token(req);
    const calls = mutate((db) => {
      const member = memberByToken(db, t);
      const session = db.sessions.find((s) => s.id === id && s.member_id === member.id);
      if (!session) throw new NotFound(`session ${id} not found for this member`);
      session.status = "completed";
      session.results = {
        pain_before: null,
        pain_after: null,
        member_comments: "",
        ...results,
        exercises: (results.exercises as Partial<SessionResults["exercises"][number]>[]).map((e) => ({
          level: 1,
          reps_target: 0,
          form_score: 0,
          max_knee_flexion_deg: null,
          min_knee_extension_deg: null,
          stopped_early: false,
          notes: "",
          ...e,
        })),
      } as SessionResults;
      // The member portal asks pain after the session (SPEC 7.2); use it if it arrived first.
      if (session.results.pain_after == null) {
        const after = db.checkins.filter((c) => c.session_id === id).at(-1);
        if (after) session.results.pain_after = after.pain;
      }
      return evaluateMember(db, member.id);
    });
    return ok({ ok: true, calls_started: calls.map((c) => c.id) });
  });
}

/** Testing aid: what was saved for this session. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/results">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const db = getDb();
    const member = memberByToken(db, token(req));
    const session = db.sessions.find((s) => s.id === id && s.member_id === member.id);
    if (!session) throw new NotFound(`session ${id} not found for this member`);
    return ok({ session_id: id, status: session.status, results: session.results });
  });
}

export const OPTIONS = preflight;
