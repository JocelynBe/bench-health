// GET /api/ui-agent/token?mode=text|voice: short-lived ElevenLabs credentials so the browser can talk to the
// on-page agent without seeing the API key. Not in SPEC.md yet.
import type { NextRequest } from "next/server";
import { fail, handle } from "@/lib/http";
import { elevenLabsKey, findUiAgentId, uiAgentCredentials } from "@/lib/ui-agent/agent";

let agentId: string | null = null;

export async function GET(req: NextRequest) {
  return handle(async () => {
    const mode = new URL(req.url).searchParams.get("mode") === "voice" ? "voice" : "text";
    // Credentials for this site's own pages only: no CORS headers, and requests from other sites are refused.
    const site = req.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return Response.json({ ok: false, error: "not allowed from another site" }, { status: 403 });
    const key = elevenLabsKey();
    if (!key) return fail("the page agent is not configured: set ELEVENLABS_API_KEY", 503);
    agentId ??= await findUiAgentId(key);
    if (!agentId) return fail("the page agent does not exist yet; run npm run ui-agent", 503);
    return Response.json(await uiAgentCredentials(key, agentId, mode));
  });
}
