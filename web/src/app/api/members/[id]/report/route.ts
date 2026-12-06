// GET /api/members/{id}/report: outcome report. SPEC.md section 6.4.
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/data";
import { handle, ok } from "@/lib/http";
import { buildReport } from "@/lib/report";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/members/[id]/report">) {
  return handle(async () => {
    const { id } = await ctx.params;
    return ok(buildReport(getDb(), id));
  });
}
