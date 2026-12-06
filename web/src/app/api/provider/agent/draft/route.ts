// POST /api/provider/agent/draft: Claude drafts the next step for one inbox item (SPEC.md 7.3).
// Answers 503 when Claude is unavailable; the provider app then shows its protocol draft.
import { body, fail, handle, ok } from "@/lib/http";
import { draftNextStep, type DraftRequest } from "@/lib/inbox-agent";

export async function POST(req: Request) {
  return handle(async () => {
    const input = await body<DraftRequest>(req);
    if (!input.key || !input.item?.text || !input.chart) return fail("key, item and chart are required");
    try {
      return ok({ draft: await draftNextStep(input), source: "claude" });
    } catch (e) {
      return fail(`agent unavailable: ${(e as Error).message}`, 503);
    }
  });
}
