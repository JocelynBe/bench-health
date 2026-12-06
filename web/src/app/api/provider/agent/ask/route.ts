// POST /api/provider/agent/ask: Claude answers the doctor's question about the case in focus
// (SPEC.md 7.3). Answers 503 when Claude is unavailable.
import { body, fail, handle, ok } from "@/lib/http";
import { answerQuestion, type AskRequest } from "@/lib/inbox-agent";

export async function POST(req: Request) {
  return handle(async () => {
    const input = await body<AskRequest>(req);
    if (!input.key || !input.question?.trim() || !input.context) return fail("key, question and context are required");
    try {
      return ok({ answer: await answerQuestion(input), source: "claude" });
    } catch (e) {
      return fail(`agent unavailable: ${(e as Error).message}`, 503);
    }
  });
}
