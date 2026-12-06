// One structured Claude call for the provider app's agents (inbox drafts, visit briefs), with an
// in-memory cache and a short "offline" window after an auth or network failure so pages fall
// back to their local drafts at once instead of waiting.
import type { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { claude, MODEL } from "./claude";

const cache = new Map<string, unknown>();
let offlineUntil = 0;

export class AgentOffline extends Error {}

export async function structured<S extends z.ZodType>(opts: { schema: S; system: string; user: string; cacheKey: string; maxTokens?: number }): Promise<z.infer<S>> {
  const hit = cache.get(opts.cacheKey);
  if (hit) return hit as z.infer<S>;
  if (Date.now() < offlineUntil) throw new AgentOffline("agent offline");
  try {
    const response = await claude().messages.parse(
      {
        model: MODEL,
        max_tokens: opts.maxTokens ?? 2000,
        output_config: { effort: "low", format: zodOutputFormat(opts.schema) },
        system: opts.system,
        messages: [{ role: "user", content: opts.user }],
      },
      { timeout: 25_000, maxRetries: 0 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error(`no answer (stop_reason ${response.stop_reason})`);
    cache.set(opts.cacheKey, response.parsed_output);
    return response.parsed_output as z.infer<S>;
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (/api.?key|auth|credential|connect|ENOTFOUND|ECONNREFUSED|401|403/i.test(msg)) offlineUntil = Date.now() + 5 * 60_000;
    throw e;
  }
}
