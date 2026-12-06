// POST /api/checkins?t={token} { pain, note?, session_id?, mobility?, source? }: check-in from the member portal,
// or from the video session's voice coach (source "session").
// After a session it records that session's pain_after (SPEC 7.2) and how everyday movements felt.
import { mutate, now } from "@/lib/data";
import { preflight } from "@/lib/cors";
import { evaluateMember, memberByToken, NotFound } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import { newId } from "@/lib/ids";
import { redFlagsIn } from "@/lib/rules";
import type { CheckinRequest, CheckinResponse, Effort, Mobility } from "@/lib/api-types";

const EFFORTS: Effort[] = ["easy", "a_bit_hard", "very_hard"];
const validMobility = (m: unknown): m is Mobility =>
  typeof m === "object" && m != null && (["stairs", "chair", "walking"] as const).every((k) => EFFORTS.includes((m as Mobility)[k]));

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<CheckinRequest>(req);
    const pain = Number(b.pain);
    if (!Number.isFinite(pain) || pain < 0 || pain > 10) return fail("pain must be 0-10");
    if (b.mobility !== undefined && !validMobility(b.mobility)) return fail(`mobility needs stairs, chair and walking, each one of ${EFFORTS.join(", ")}`);
    const t = token(req);
    const out = mutate((db) => {
      const member = memberByToken(db, t);
      const note = (b.note ?? "").trim();
      const session = b.session_id ? db.sessions.find((s) => s.id === b.session_id && s.member_id === member.id) : undefined;
      if (b.session_id && !session) throw new NotFound(`session ${b.session_id} not found for this member`);
      const bySession = b.source === "session" && session != null;
      // The session's voice coach may correct the number it recorded: one check-in per session from it.
      const earlier = bySession ? db.checkins.find((c) => c.session_id === session.id && c.source === "session") : undefined;
      if (earlier) Object.assign(earlier, { pain, note: note || earlier.note });
      else
        db.checkins.push({
          id: newId("chk"),
          member_id: member.id,
          at: now(db).toISOString(),
          pain,
          note,
          source: bySession ? "session" : "portal",
          ...(session && { session_id: session.id }),
          ...(b.mobility && { mobility: b.mobility }),
        });
      if (session?.results && (session.results.pain_after == null || bySession)) session.results.pain_after = pain;
      const calls = evaluateMember(db, member.id);
      const redFlags = redFlagsIn(note);
      return { calls, redFlags };
    });
    // The portal shows emergency guidance when urgent is true.
    return ok({ ok: true, urgent: out.redFlags.length > 0 || pain >= 8, red_flags: out.redFlags, call_started: out.calls.length > 0 } satisfies CheckinResponse);
  });
}

export const OPTIONS = preflight;
