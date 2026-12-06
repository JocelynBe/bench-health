// POST /api/sessions/{id}/profile/notes?t={token} { text }: the session's voice coach adds a note to the member's profile. SPEC.md section 7.2.
import type { NextRequest } from "next/server";
import type { ProfileNoteResponse } from "@/lib/api-types";
import { preflight } from "@/lib/cors";
import { mutate, now } from "@/lib/data";
import { memberByToken, NotFound } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import { newId } from "@/lib/ids";
import type { ProfileNote } from "@/lib/types";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/profile/notes">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const b = await body<{ text?: unknown }>(req);
    const text = typeof b.text === "string" ? b.text.trim().slice(0, 1000) : "";
    if (!text) return fail("text is required");
    const t = token(req);
    const note = mutate((db) => {
      const member = memberByToken(db, t);
      if (!db.sessions.some((s) => s.id === id && s.member_id === member.id)) throw new NotFound(`session ${id} not found for this member`);
      const n: ProfileNote = { id: newId("note"), member_id: member.id, at: now(db).toISOString(), by: "session_coach", session_id: id, text };
      (db.notes ??= []).push(n);
      return n;
    });
    return ok({ ok: true, note } satisfies ProfileNoteResponse);
  });
}

export const OPTIONS = preflight;
