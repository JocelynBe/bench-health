// POST /api/calls/{id}/result: the structured outcome of a finished call. Applies plan changes
// within the provider's limits; anything else, and any red flag, becomes a provider alert.
import type { NextRequest } from "next/server";
import { mutate } from "@/lib/data";
import { recordCallResult, type CallResultInput } from "@/lib/engine";
import { body, fail, handle, ok } from "@/lib/http";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/calls/[id]/result">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const b = await body<CallResultInput>(req);
    if (typeof b.summary !== "string") return fail("summary is required");
    const input: CallResultInput = {
      ...b,
      reasons: b.reasons ?? [],
      pain: b.pain ?? null,
      red_flags: b.red_flags ?? [],
      proposed_changes: b.proposed_changes ?? [],
    };
    const call = mutate((db) => recordCallResult(db, id, input));
    return ok({ call });
  });
}
