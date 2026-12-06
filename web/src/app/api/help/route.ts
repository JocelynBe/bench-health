// POST /api/help?t={token} { reason, note? }: the member's "I need help" buttons. Starts a call.
import { mutate } from "@/lib/data";
import { preflight } from "@/lib/cors";
import { addAlert, memberByToken, queueCall } from "@/lib/engine";
import { body, fail, handle, ok, token } from "@/lib/http";
import type { HelpReason, HelpRequest, HelpResponse } from "@/lib/api-types";

const REASONS: Record<HelpReason, string> = {
  pain: "said it hurts too much",
  too_hard: "said the exercises are too hard",
  schedule: "asked to change the schedule",
  question: "has a question",
};

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<HelpRequest>(req);
    if (!(b.reason in REASONS)) return fail(`reason must be one of ${Object.keys(REASONS).join(", ")}`);
    const t = token(req);
    const call = mutate((db) => {
      const member = memberByToken(db, t);
      const detail = `${REASONS[b.reason]} using the help button${b.note ? `: "${b.note}"` : ""}`;
      if (b.reason === "pain")
        addAlert(db, { member_id: member.id, severity: "urgent", type: "pain", message: `${member.name.split(" ")[0]} tapped "It hurts too much"${b.note ? `: "${b.note}"` : ""}`, source: null });
      return queueCall(db, member.id, "member_request", detail);
    });
    return ok({ ok: true, call_id: call.id } satisfies HelpResponse);
  });
}

export const OPTIONS = preflight;
