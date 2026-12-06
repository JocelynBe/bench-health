// POST /api/sessions/{id}/profile/escalate?t={token} { reason, pain? }: the session's voice coach escalates the member to the care team.
// Opens an urgent alert, or updates the one this session already has. SPEC.md section 7.2.
import type { NextRequest } from "next/server";
import type { EscalateResponse } from "@/lib/api-types";
import { preflight } from "@/lib/cors";
import { mutate } from "@/lib/data";
import { addAlert, memberByToken, NotFound } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import { reportsRedFlag } from "@/lib/rules";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/sessions/[id]/profile/escalate">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const b = await body<{ reason?: unknown; pain?: unknown }>(req);
    const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 500) : "";
    if (!reason) return fail("reason is required");
    const pain = b.pain == null ? null : Number(b.pain);
    if (pain !== null && (!Number.isFinite(pain) || pain < 0 || pain > 10)) return fail("pain must be 0-10");
    const t = token(req);
    const alertId = mutate((db) => {
      const member = memberByToken(db, t);
      if (!db.sessions.some((s) => s.id === id && s.member_id === member.id)) throw new NotFound(`session ${id} not found for this member`);
      // A reported symptom, or an escalation with no pain number, is a red flag. Pain alone is a pain alert.
      const type = reportsRedFlag(reason) || pain === null ? "red_flag" : "pain";
      const message = `Escalated by the session coach${pain !== null ? `, pain ${pain}/10 (baseline ${member.baseline_pain}/10)` : ""}: ${reason}`;
      // The pain rules may already have alerted for this session: while that alert is open, add to it instead of opening a second one.
      // Its type and its own text stay, and an alert the care team already handled is never reopened or rewritten.
      const existing = db.alerts.find((a) => a.member_id === member.id && a.source === id && a.status === "open" && (a.type === "pain" || a.type === "red_flag"));
      if (!existing) return addAlert(db, { member_id: member.id, severity: "urgent", type, message, source: id }).id;
      existing.severity = "urgent";
      const [own] = existing.message.split("\n");
      existing.message = own.startsWith("Escalated by the session coach") ? message : `${own}\n${message}`.slice(0, 1200);
      return existing.id;
    });
    return ok({ ok: true, alert_id: alertId } satisfies EscalateResponse);
  });
}

export const OPTIONS = preflight;
