// GET /api/coach/token?t={token}: a short-lived ElevenLabs token so the browser can talk to the voice coach
// without seeing the API key. Not in SPEC.md yet.
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/data";
import { memberByToken } from "@/lib/engine";
import { fail, handle, ok, token } from "@/lib/http";
import { coachToken, elevenLabsKey, findCoachAgentId } from "@/lib/session/coach-agent";

let agentId: string | null = null;

export async function GET(req: NextRequest) {
  return handle(async () => {
    memberByToken(getDb(), token(req));
    const key = elevenLabsKey();
    if (!key) return fail("voice coach is not configured", 503);
    agentId ??= await findCoachAgentId(key);
    if (!agentId) return fail("voice coach agent does not exist; run npm run coach-agent", 503);
    return ok({ token: await coachToken(key, agentId) });
  });
}
