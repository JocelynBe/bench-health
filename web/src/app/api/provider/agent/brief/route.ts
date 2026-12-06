// POST /api/provider/agent/brief: Claude prepares a pre-visit brief for one appointment
// (SPEC.md 7.3). Answers 503 when Claude is unavailable; the provider app then builds its own.
import { body, fail, handle, ok } from "@/lib/http";
import { prepareBrief, type BriefRequest } from "@/lib/visit-brief";

export async function POST(req: Request) {
  return handle(async () => {
    const input = await body<BriefRequest>(req);
    if (!input.key || !input.appointment?.reason || !input.chart) return fail("key, appointment and chart are required");
    try {
      return ok({ brief: await prepareBrief({ ...input, open_items: input.open_items ?? [] }), source: "claude" });
    } catch (e) {
      return fail(`agent unavailable: ${(e as Error).message}`, 503);
    }
  });
}
