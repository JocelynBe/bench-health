// GET /api/calls?status=queued: calls for the voice agent to place.
// POST /api/calls { member_id, trigger?, detail? }: start a call by hand (demo panel).
import { getDb, mutate } from "@/lib/data";
import { findMember, queueCall } from "@/lib/engine";
import { body, handle, ok } from "@/lib/http";
import type { CallTrigger } from "@/lib/types";

export async function GET(req: Request) {
  return handle(() => {
    const status = new URL(req.url).searchParams.get("status");
    const calls = getDb().calls.filter((c) => !status || c.status === status);
    return ok({ calls });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<{ member_id: string; trigger?: CallTrigger; detail?: string }>(req);
    const call = mutate((db) => {
      findMember(db, b.member_id);
      return queueCall(db, b.member_id, b.trigger ?? "member_request", b.detail ?? "a check-in call started by the care team");
    });
    return ok({ call }, 201);
  });
}
